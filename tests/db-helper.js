import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export function database(){
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('../drizzle/0000_budget.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('../drizzle/0001_checkpoints.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('../drizzle/0002_missions.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('../drizzle/0003_routing.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('../drizzle/0004_quality.sql',import.meta.url),'utf8'));
 return {prepare(sql){const stmt=db.prepare(sql);return {bind(...values){
 const args=sql.includes('?1')?[Object.fromEntries(values.map((v,i)=>['?'+(i+1),v]))]:values;
 return {async all(){return {results:stmt.all(...args)}},async first(){return stmt.get(...args)},async run(){return {meta:stmt.run(...args)}}};
 }}}};
}
