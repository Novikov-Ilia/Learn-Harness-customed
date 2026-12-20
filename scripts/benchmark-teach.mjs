// Explicit opt-in. Synthetic cases only, no access to the user's files or chat history.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createTeacherAgent } from "../src/agent/teacher-agent.ts";
import { createTeacherTools } from "../src/agent/tools.ts";
import { GEMINI_CLI_MODELS } from "../src/agent/gemini-cli/provider.ts";
import { streamGeminiCli } from "../src/agent/gemini-cli/stream.ts";
import { chatStore } from "../src/store/chats.ts";
import { jobStore } from "../src/store/jobs.ts";
assert.equal(process.env.LH_BENCH_GEMINI, "hydrogen");
assert.ok(process.env.LH_AUTH_FILE && process.env.LH_DATA_DIR);
assert.ok(process.env.LH_DATA_DIR.endsWith("/synthetic-teach"));
const model = GEMINI_CLI_MODELS.find(m=>m.id==="gemini-4-hydrogen");
assert.equal(model.provider,"gemini-cli");
const switches = JSON.parse(readFileSync(join(process.env.LH_DATA_DIR,"settings.json"),"utf8")).agent.prompts;
const cases = [
	"План уже согласован, узел axes. Сначала краткая теория о переносе осей, затем полные решения по порядку, затем тесты. Задача А: докажи, что для любого тела существуют две параллельные оси вне центра масс, для которых J₂=J₁+md². Задача Б: вычисли с выводом тензор инерции однородного прямого кругового конуса высоты h и радиуса R в главных центральных осях. Условия полные.",
	"План уже согласован, узел axes. Только разбор, без тестов. Объясни с выводом, когда для параллельных осей можно прибавлять md², и реши: центральный момент инерции 2 кг·м², масса 3 кг, расстояние 2 м. Найди новый момент инерции."
];
try {
	for (let i=0;i<3;i++) {
		const {id} = chatStore.createChat("Synthetic");
		chatStore.saveTree(id,{nodes:[{id:"axes",title:"Перенос осей"},{id:"cone",title:"Конус"}],edges:[],version:1});
		const tools = createTeacherTools({chatId:id,chatStore,jobStore,spawn(){throw Error("no jobs");}});
		const allowed = Object.fromEntries(Object.entries(tools).filter(([name])=>["quiz","explain","ask_user_question","plan_init","plan_progress"].includes(name)));
		let calls=0;
		const agent = createTeacherAgent(undefined,{chatId:id,promptSwitches:switches,tools:allowed,engine:{model,level:"off",
			streamFn:(m,context,opts)=>{assert.equal(m.id,model.id); assert.ok(++calls<=3);return streamGeminiCli(m,context,opts);}}});
		const timer=setTimeout(()=>agent.abort(),90000);
		try { await agent.prompt(cases[Number(process.argv[2]??0)]); } finally {clearTimeout(timer);}
		const results=agent.state.messages.filter(m=>m.role==="assistant").map(m=>({stop:m.stopReason,error:m.errorMessage,usage:m.usage,
			text:m.content.filter(p=>p.type==="text").map(p=>p.text).join(""),tools:m.content.filter(p=>p.type==="toolCall").map(p=>[p.name,p.arguments.type])}));
		console.log(JSON.stringify({i,calls,results}));
		if (!results.length || results.some(r=>r.error||r.stop==="aborted"||/verification required/i.test(r.text))) {process.exitCode=2;break;}
	}
} finally { await streamGeminiCli.dispose(); }
