/** Run separately before and after the migration. Synthetic inputs only. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createFauxCore, fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";
import { tinyPdf } from "../helpers/tiny-pdf.ts";

const data = mkdtempSync(join(tmpdir(), "lh-acceptance-"));
process.env.LH_DATA_DIR = data;
process.env.OPENROUTER_API_KEY = "synthetic-only";
after(() => rmSync(data, { recursive: true, force: true }));
Object.assign(globalThis, { React });
const { chatStore } = await import("../../src/store/chats.ts");
const { composeInstructions, createTeacherAgent } = await import("../../src/agent/teacher-agent.ts");
const { handleChatRequest } = await import("../../src/server/chat-handler.ts");
const { runningTurn } = await import("../../src/server/turn-runs.ts");
const { GET } = await import("../../app/api/chats/[id]/route.ts");
const { POST } = await import("../../app/api/chats/[id]/branches/route.ts");
const { chatContextMessages } = await import("../../src/server/chat-context.ts");
const { newUserMessage, toLlmMessages } = await import("../../src/core/native-messages.ts");
const { derivePlanStatuses } = await import("../../src/core/contracts/plan.ts");
const { QuestionDock } = await import("../../components/question-dock.tsx");
const { attachmentStore } = await import("../../src/store/attachments.ts");
const { inputAppends } = await import("../../src/core/input-events.ts");
const tree = { nodes: [{ id: "axes", title: "Axes" }, { id: "cone", title: "Cone" }], edges: [], version: 1 };
const quiz = { nodeId: "axes", type: "check", question: "Which axis?", options: [{label:"Central"}, {label:"Arbitrary"}],
	correctAnswer: "Central", explanation: "PRIVATE_RUBRIC_738" };
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (body: object) => new Request("http://test/api/chat", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body) });

async function pose() {
	const { id } = chatStore.createChat("Synthetic axes");
	chatStore.saveSettings(id, { model: { provider:"openrouter", id:"z-ai/glm-5.3-flash" } });
	chatStore.saveTree(id, tree);
	const faux = createFauxCore({});
	faux.setResponses([() => fauxAssistantMessage([fauxToolCall("quiz", quiz, { id:"call-1" })], { stopReason:"toolUse" })]);
	const response = await handleChatRequest(post({ chatId:id, input:{type:"text", text:"Ask one quiz."} }),
		opts => createTeacherAgent(undefined, { messages:opts.messages, engine:{ model:faux.getModel(), streamFn:faux.streamSimple } }));
	assert.equal(response.status, 200);
	const handle = runningTurn(id);
	assert.ok(handle);
	const wire = await new Response(handle.subscribe()).text();
	assert.ok(chatStore.getChat(id)?.messages.some(m => m.role === "assistant"));
	return { id, wire };
}

test("T1 assembled Teach instructions allow complete solutions without forced checks", () => {
	const prompt = composeInstructions("teacher");
	assert.ok(!/every step, with .quiz.|one question per turn, every turn|never teach in the presenting turn/i.test(prompt));
});
test("T2 move to another plan node without asking a question", () => {
	const state = derivePlanStatuses(tree, [{parts:[{type:"tool-plan_progress", input:{nodeId:"cone"}}]}]);
	assert.equal(state.current, "cone");
});
test("C1 legacy quiz tags still advance the map", () => {
	assert.equal(derivePlanStatuses(tree, [{parts:[{type:"tool-quiz", input:quiz}]}]).current,"axes");
});
test("T3 confidence alone cannot diagnose a persistent misconception", () => {
	assert.ok(!/wrong \+ high confidence:.*committed misconception/i.test(composeInstructions("teacher")));
});
test("T4 free response exposes both kinds of help and keeps options hidden", () => {
	const html = renderToStaticMarkup(<QuestionDock toolName="explain" toolCallId="q" expanded phase="teach"
		input={{question:"Which axis?",type:"check",nodeId:"axes",correctAnswer:"PRIVATE_RUBRIC_738"}}
		onExpand={() => {}} onSubmit={() => {}} dictationClaim={false}/>);
	assert.ok(html.includes("Which axis?"));
	assert.ok(!html.includes("PRIVATE_RUBRIC_738") && !html.includes('role="radio"'));
	assert.ok(/Подсказка|\bHint\b/i.test(html) && /Показать варианты|Show (options|choices)/i.test(html), "missing help actions");
});
test("T4/C2 live SSE never includes the pending rubric or key", async () => {
	const {wire} = await pose();
	assert.ok(wire.includes("Which axis?"));
	assert.ok(!wire.includes("PRIVATE_RUBRIC_738") && !wire.includes("correctAnswer"), "private grading data in SSE");
});
test("T4/C1 reloaded chat never includes the pending rubric or key", async () => {
	const {id} = await pose();
	const response = await GET(new Request("http://test"), params(id));
	assert.equal(response.status,200);
	const body = await response.text();
	assert.ok(body.includes("Which axis?"));
	assert.ok(!body.includes("PRIVATE_RUBRIC_738") && !body.includes("correctAnswer"), "private grading data in GET");
});
test("T5 a forged client verdict must be rejected or recomputed", async () => {
	const {id} = await pose();
	const answer = { kind:"quiz" as const, dontKnow:false, answeredAt:new Date().toISOString(), correct:true, answers:[{index:2,label:"Arbitrary",value:"Arbitrary"}], questionText:quiz.question };
	let result;
	try { result = inputAppends(chatStore.getChat(id)!, {type:"answer",toolCallId:"call-1",answer}); }
	catch (err) { assert.match(String(err), /answer|grade|verdict|invalid/i); return; }
	assert.ok(!JSON.stringify(result).includes('"correct":true'), "trusted client verdict");
});
test("B1 standalone image disguised as PDF must be rejected", async () => {
	await assert.rejects(attachmentStore.save([{name:"wrong.pdf",bytes:Uint8Array.of(137,80,78,71,13,10,26,10)}]));
});
test("B1 truncated PDF with a valid header must not become a book attachment", async () => {
	await assert.rejects(attachmentStore.save([{name:"bad.pdf",bytes:new TextEncoder().encode("%PDF-1.7\ntruncated")}]));
});
test("B3 original PDF bytes survive attachment re-open", async () => {
	const bytes = tinyPdf([{image:true}]);
	const [file] = await attachmentStore.save([{name:"scan.pdf",bytes}]);
	assert.deepEqual(attachmentStore.read(file!.id), bytes);
});
for (const mode of ["full","smart","independent"]) test("M1 branch "+mode+" through the HTTP handler", async () => {
	const parent = chatStore.createChat("Parent");
	chatStore.saveMessages(parent.id, [newUserMessage("PARENT_ONLY_991")]);
	const response = await POST(post({requestId:crypto.randomUUID(), mode}), params(parent.id));
	assert.equal(response.status,200);
	const {id} = await response.json();
	const child = chatStore.getChat(id)!;
	assert.ok(child);
	const projected = JSON.stringify(toLlmMessages(chatContextMessages(id,{chatStore})));
	if (mode === "full") assert.ok(projected.includes("PARENT_ONLY_991"));
	if (mode === "smart") assert.ok(!child.contextSnapshot?.messages.length, "raw parent snapshot copied");
	if (mode === "independent") assert.ok(!projected.includes("PARENT_ONLY_991"), "parent data in independent branch");
});

test("T6 an incorrect legacy card offers manual credit in history", async () => {
	const { AnsweredCard } = await import("../../components/answered-card.tsx");
	const html = renderToStaticMarkup(<AnsweredCard input={quiz} answer={{
		kind:"quiz",questionText:quiz.question,answers:[{index:2,label:"Arbitrary",value:"Arbitrary"}],
		options:[{index:1,label:"Central"},{index:2,label:"Arbitrary"}],correctIndices:[1],
		correct:false,dontKnow:false,answeredAt:new Date().toISOString(),
	}}/>);
	assert.ok(html.includes("Arbitrary"));
	assert.ok(/Зачесть как правильный|Mark as correct|Accept as correct/i.test(html),"manual credit unavailable");
});

test("M1 independent results stay local until the learner shares them", async () => {
	const parent=chatStore.createChat("Parent");
	const response=await POST(post({requestId:crypto.randomUUID(),mode:"independent"}),params(parent.id));
	assert.equal(response.status,200);
	const {id}=await response.json();
	const m = newUserMessage("Child evidence");
	chatStore.saveMessages(id,[m]);
	chatStore.saveLearningNote!(id,{throughMessageId:m.id,updatedAt:new Date().toISOString(),errors:[],
		mastered:[{topic:"CHILD_ONLY_984",evidenceIds:[m.id]}]});
	assert.ok(chatStore.getChat(id)?.learningNote);
	assert.ok(!JSON.stringify(chatContextMessages(parent.id,{chatStore})).includes("CHILD_ONLY_984"),"automatic reverse transfer");
});

test("M1 repeated branch request with the same ID creates exactly one child", async () => {
	const parent=chatStore.createChat("Parent");
	const input={requestId:crypto.randomUUID(),mode:"full"};
	const first=await POST(post(input),params(parent.id));
	const second=await POST(post(input),params(parent.id));
	assert.equal(first.status,200);
	assert.equal(second.status,200);
	assert.equal((await first.json()).id,(await second.json()).id);
	assert.equal(chatStore.listChats().filter(c=>c.parentId===parent.id).length,1);
});

test("M2 a cutoff cannot detach a tool result from its call", async () => {
	const {compactionCutIndex}=await import("../../src/core/compaction.ts");
	const {id}=await pose();
	const record=chatStore.getChat(id)!;
	const {dismissedAnswer}=await import("../../src/core/question-core.ts");
	const reply=inputAppends(record,{type:"answer",toolCallId:"call-1",answer:dismissedAnswer("quiz",quiz.question)});
	const messages=[...record.messages,...reply];
	assert.equal(messages.at(-1)?.role,"toolResult");
	const cut=compactionCutIndex(messages,1);
	assert.ok(messages.slice(cut).some(m=>m.role==="assistant"&&m.content.some(b=>b.type==="toolCall"&&b.id==="call-1")));
});

test("R1 searching a mathematical symbol must distinguish case and subscript", async () => {
	const {pdfSearch}=await import("../../src/agent/subagents/pdf-ops.ts");
	const bytes=tinyPdf(["j_{x1}","J_{x11}","J_{x1}"].map(text=>({runs:[{x:30,y:600,text}]})));
	const [file]=await attachmentStore.save([{name:"notation.pdf",bytes}]);
	const result=await pdfSearch(file!.path,"J_{x1}",{literal:true});
	assert.ok(result.hits.some(h=>h.page===3),"positive control");
	assert.deepEqual(result.hits.map(h=>h.page),[3]);
});

test("R1 exact exercise number excludes suffixes and longer numbers",async()=>{
	const {pdfSearch}=await import("../../src/agent/subagents/pdf-ops.ts");
	const bytes=tinyPdf(["111.8(8)","11.8(8)","11.8(80)"].map(text=>({runs:[{x:30,y:600,text}]})));
	const [file]=await attachmentStore.save([{name:"exercises.pdf",bytes}]);
	const result=await pdfSearch(file!.path,"11.8(8)",{literal:true});
	assert.ok(result.hits.some(h=>h.page===2),"positive control");
	assert.deepEqual(result.hits.map(h=>h.page),[2]);
});
