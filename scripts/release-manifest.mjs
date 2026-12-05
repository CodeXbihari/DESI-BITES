import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [environment,output]=process.argv.slice(2);
const projects={staging:'wfjsjsmbesykvvbcsqft',production:'cxqulxxpaorglpwowaoq'};
if(!projects[environment])throw Error('Choose staging or production explicitly.');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const dirty=git('status','--porcelain').length>0;
const manifest={environment,projectRef:projects[environment],gitSha:git('rev-parse','HEAD'),
 branch:git('branch','--show-current'),dirty,createdAt:new Date().toISOString(),
 lockfileSha256:createHash('sha256').update(readFileSync('package-lock.json')).digest('hex'),
 productionPromotionApproved:false};
if(output){
 if(dirty)throw Error('Refusing to stamp a release artifact from a dirty workspace. Review and commit its baseline first.');
 writeFileSync(output,JSON.stringify(manifest,null,2)+'\n');
}else console.log(JSON.stringify(manifest,null,2));
