import {readFileSync} from "node:fs";
import {join} from "node:path";
import {pdfSearch} from "../src/agent/subagents/pdf-ops.ts";
const dir=process.argv[2];
const tests=JSON.parse(readFileSync(join(dir,"queries.json"),"utf8"));
const scan=JSON.parse(readFileSync(join(dir,"scan-queries.json"),"utf8"));
const result=[];
if(process.argv[3]==="cold"){
	const item=tests[Number(process.argv[4])];
	const start=performance.now();
	const {hits}=await pdfSearch(join(dir,"corpus.pdf"),item.query,{literal:true,contextLines:0});
	console.log(JSON.stringify({ms:performance.now()-start,hits:hits.length}));
	process.exit(0);
}
for (const [file,items] of [["corpus.pdf",tests],["scan.pdf",scan]]) {
	for (const pass of ["first","repeat"]) for (const {query,page,group} of items) {
		const start=performance.now();
		const {hits}=await pdfSearch(join(dir,file),query,{literal:true,contextLines:0});
		const ms=performance.now()-start;
		const pages=[...new Set(hits.map(h=>h.page))];
		result.push({group,pass,ms,top:pages[0]===page,within:pages.slice(0,5).includes(page),count:pages.length});
	}
}
console.log(JSON.stringify(result));
