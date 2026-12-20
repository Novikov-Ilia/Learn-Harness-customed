import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {join} from "node:path";
import {readFileSync,readdirSync} from "node:fs";
import assert from "node:assert/strict";
import puppeteer from "puppeteer-core";
const dir=process.argv[2],data=join(dir,"browser-data");
const examples=readdirSync(join(data,"chats")).map(f=>JSON.parse(readFileSync(join(data,"chats",f),"utf8")));
const room=examples.find(c=>c.title===process.env.LH_BENCH_ROOM);
assert.ok(room);
const probe=createServer();
await new Promise(r=>probe.listen(0,"127.0.0.1",r));
const port=probe.address().port;
await new Promise(r=>probe.close(r));
const origin="http://127.0.0.1:"+port;
const server=spawn(process.execPath,["server.js"],{cwd:join(dir,"server"),env:{
	PATH:process.env.PATH,HOME:process.env.HOME,PORT:String(port),HOSTNAME:"127.0.0.1",LH_DATA_DIR:data,
	LH_AUTH_FILE:join(dir,"browser-data","auth.json"),NEXT_TELEMETRY_DISABLED:"1"
},stdio:["ignore","ignore","inherit"]});
let browser;
try {
	for(let i=0;i<60;i++){
		try {if((await fetch(origin+"/api/chats")).ok) break;} catch { /* wait for Next */ }
		await new Promise(r=>setTimeout(r,200));
	}
	browser=await puppeteer.launch({executablePath:"/usr/bin/google-chrome",headless:true,
		args:["--disable-background-networking","--disable-sync","--disable-extensions","--no-first-run"]});
	const page=await browser.newPage();
	await page.setViewport({width:1366,height:840});
	await page.setRequestInterception(true);
	let sends=0;
	page.on("request",r=>{
		if(r.method()==="POST"&&r.url()===origin+"/api/chat") sends++;
		if(!r.url().startsWith(origin+"/")||r.method()!=="GET") void r.abort();
		else void r.continue();
	});
	const url=origin+"/chat/"+room.id;
	const open=async()=>{
		const res=await page.goto(url,{waitUntil:"domcontentloaded",timeout:30000});
		assert.equal(res.status(),200);
		await page.waitForSelector('[data-testid="question-dock"],[data-testid="teach-check-reveal"]',{timeout:15000});
		const button=await page.$('[data-testid="teach-check-reveal"]');
		if(button) await button.click();
		await page.waitForSelector('[data-testid="question-dock"] [role="radio"]',{visible:true,timeout:6000});
	};
	await open();
	const form=await page.evaluate(()=>{
		const dock=document.querySelector('[data-testid="question-dock"]');
		return {answers:dock.querySelectorAll('[role="radio"]').length,hasHint:/Подсказка|\bHint\b/i.test(dock.innerText),
			hasSlider:!!dock.querySelector('[data-testid="confidence-slider"]'),hasLibrary:!!document.querySelector('a[href="/library"]')};
	});
	const field='[data-testid="thinking-field"] textarea,textarea[data-testid="thinking-field"],[data-testid="thinking-field"] [contenteditable="true"]';
	const node=await page.$(field);
	console.log(JSON.stringify({form,field:!!node}));
	await page.click('[data-testid="question-dock"] [role="radio"]');
	if(node)await node.type("SYNTHETIC_DRAFT");
	const state=()=>page.evaluate(()=>({selected:!!document.querySelector('[role="radio"][aria-checked="true"]'),
		hasDraft:[...document.querySelectorAll('textarea,[contenteditable="true"]')].some(e=>(e.value??e.innerText).includes("SYNTHETIC_DRAFT"))}));
	console.log("before",await state());
	await open();
	console.log("after",await state(),"sends",sends);
	for(const kind of ["planning","practice"]){
		const sample=examples.find(c=>c.kind===kind);
		if(!sample){console.log(kind,"missing");continue;}
		const res=await page.goto(origin+"/chat/"+sample.id,{waitUntil:"domcontentloaded"});
		console.log(kind,res.status(),await page.evaluate(()=>document.body.innerText.length>100));
	}
} finally {await browser?.close();server.kill();}
