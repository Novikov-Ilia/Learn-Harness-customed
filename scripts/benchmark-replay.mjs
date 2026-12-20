// Offline only. Run against a disposable, isolated copy, never the active application profile.
// Only aggregate counts go to stdout. Capture the effective request after attachment hydration.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createFauxCore, fauxAssistantMessage, fauxText } from "@earendil-works/pi-ai";
import { getCurrentTools, getCurrentSystemPrompt } from "@earendil-works/pi-ai/utils/transcript";
import { createTeacherAgent } from "../src/agent/teacher-agent.ts";
import { chatContextMessages, createChatBranch } from "../src/server/chat-context.ts";
import { chatStore } from "../src/store/chats.ts";
import { jobStore } from "../src/store/jobs.ts";
import { hydrateAttachmentMessages } from "../src/server/attachments.ts";
import { toLlmMessages, newUserMessage } from "../src/core/native-messages.ts";
import { estimateTokens } from "../src/core/compaction.ts";
import { PATHS } from "../config.ts";

assert.ok(PATHS.data.endsWith("/replay") && process.env.LH_DATA_DIR === PATHS.data);
globalThis.fetch = async () => { throw Error("offline replay"); };
const read = path => JSON.parse(readFileSync(path,"utf8"));
const settings = read(join(PATHS.data,"settings.json"));
const jobs = readdirSync(join(PATHS.data,"jobs")).filter(f=>f.endsWith(".json")).map(f=>read(join(PATHS.data,"jobs",f)));
const aggregate = steps => {
	const sum = key => steps.reduce((n,s)=>n+(s[key]??0),0);
	const fresh=sum("inputTokens"),read=sum("cacheReadTokens"),write=sum("cacheWriteTokens");
	return {calls:steps.length, unknown:steps.filter(s=>!s.inputTokens&&!s.outputTokens&&!s.cacheReadTokens).length,
		fresh,read,write,inbound:fresh+read+write,out:sum("outputTokens")};
};
const qnames = ["quiz","explain","ask_user_question","recall","probe"];
function pace(messages) {
	const pending=new Map(), answers=[];
	let invalid=0,repeat=0;
	for (const m of messages) {
		if (m.role==="assistant") for(const p of m.content) {
			if(p.type==="toolCall" && qnames.includes(p.name)) pending.set(p.id,p.arguments);
		}
		if (m.role!=="toolResult" || !pending.has(m.toolCallId)) continue;
		const q=pending.get(m.toolCallId);
		pending.delete(m.toolCallId);
		if(m.isError){ invalid++;continue; }
		const a=m.details??{};
		const prev=answers.at(-1);
		if(prev?.wrong && q.nodeId && prev.node===q.nodeId) repeat++;
		answers.push({node:q.nodeId,predict:q.type==="predict",skip:!!a.dismissed,unknown:!!a.dontKnow,
			wrong:a.correct===false&&!a.dontKnow&&!a.dismissed});
	}
	return {resolved:answers.length,submitted:answers.filter(a=>!a.skip).length,skipped:answers.filter(a=>a.skip).length,
		predictions:answers.filter(a=>a.predict).length,unknown:answers.filter(a=>a.unknown).length,wrong:answers.filter(a=>a.wrong).length,
		nextSameNodeAfterWrong:repeat,invalid,pending:pending.size};
}
async function capture(id,history) {
	const faux=createFauxCore({});
	let result;
	faux.setResponses([context=>{
		const messages=context.messages;
		const system=getCurrentSystemPrompt(messages),tools=getCurrentTools(messages);
		const history=messages.filter(m=>m.role!=="system");
		const n=estimateTokens(history);
		const images=history.flatMap(m=>Array.isArray(m.content)?m.content:[]).filter(p=>p.type==="image").length;
		const questions=history.flatMap(m=>m.role==="toolResult"&&qnames.includes(m.toolName)?[m]:
			m.role==="assistant"?[{...m,content:m.content.filter(p=>p.type==="toolCall"&&qnames.includes(p.name))}]:[]);
		const instructions=Math.ceil(system.length/4), schemas=Math.ceil(JSON.stringify(tools??[]).length/4);
		result={history:n,instructions,schemas,estimated:n+instructions+schemas,questionsWithinHistory:estimateTokens(questions),imagesWithinHistory:images};
		return fauxAssistantMessage([fauxText("END")]);
	}]);
	const agent=createTeacherAgent({chatId:id,chatStore,jobStore,spawn(){throw Error("no jobs");}},
		{engine:{model:faux.getModel(),streamFn:faux.streamSimple},messages:history,promptSwitches:settings.agent.prompts,
			toolToggles:settings.agent.tools,convertToLlm:ms=>hydrateAttachmentMessages(toLlmMessages(ms))});
	await agent.continue();
	assert.ok(result,"provider capture failed");
	return result;
}
const targets=JSON.parse(process.env.LH_BENCH_TITLES);
const report=[];
for (const title of targets) {
	const matches=chatStore.listChats().filter(c=>c.title===title);
	assert.equal(matches.length,1);
	const c=chatStore.getChat(matches[0].id);
	const m=c.messages;
	const assistant=m.filter(x=>x.role==="assistant");
	const usage=assistant.map(x=>x.usage).filter(Boolean).map(u=>({inputTokens:u.input,cacheReadTokens:u.cacheRead,cacheWriteTokens:u.cacheWrite,outputTokens:u.output}));
	const latest=m.findLastIndex(x=>x.role==="assistant");
	const ctx=localMessages=>chatContextMessages(c.id,{chatStore,localMessages});
	const historical=aggregate(c.turns.flatMap(t=>t.steps));
	const jobsByKind={};
	for(const kind of new Set(jobs.filter(j=>j.chatId===c.id).map(j=>j.kind))){
		const js=jobs.filter(j=>j.chatId===c.id&&j.kind===kind);
		jobsByKind[kind]={jobs:js.length,...aggregate(js.flatMap(j=>j.usage?.calls??(j.usage?[j.usage]:[])))};
	}
	const row={models:[...new Set(c.turns.map(t=>t.model))],local:m.length,ancestor:c.contextSnapshot?.messages.length??0,
		pace:pace(m),firstActual:aggregate(usage.slice(0,1)),lastActual:aggregate(usage.slice(-1)),assistantOnly:aggregate(usage),turnsIncludingNotes:historical,jobsByKind,
		extraction:aggregate((c.extractions??[]).flatMap(e=>Object.values(e.stages).flatMap(stage=>stage.steps??[]))),
		firstReplay:await capture(c.id,ctx(m.slice(0,m.findIndex(x=>x.role==="assistant")))),
		lastReplay:await capture(c.id,ctx(m.slice(0,latest))),depth:{}};
	// A fixed 256-character synthetic continuation per intermediate child, no remote calls.
	let parent=c.id;
	for(let depth=1;depth<=5;depth++) {
		const child=createChatBranch(parent,{requestId:crypto.randomUUID(),title:"Synthetic depth "+depth},{chatStore});
		const local=[newUserMessage("Продолжи объяснение.")];
		if([1,3,5].includes(depth)) row.depth[depth]={inherited:child.contextSnapshot.messages.length,
			...await capture(child.id,chatContextMessages(child.id,{chatStore,localMessages:local}))};
		chatStore.saveMessages(child.id,[newUserMessage(("Уровень "+depth+" ").padEnd(256,"а"))]);
		parent=child.id;
	}
	report.push(row);
}
console.log(JSON.stringify(report,null,2));
