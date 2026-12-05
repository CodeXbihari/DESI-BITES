import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [environment,output,evidenceFile]=process.argv.slice(2);
const evidence=evidenceFile?JSON.parse(readFileSync(evidenceFile,'utf8')):{};
const projects={staging:'wfjsjsmbesykvvbcsqft',production:'cxqulxxpaorglpwowaoq'};
if(!projects[environment])throw Error('Choose staging or production explicitly.');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const dirty=git('status','--porcelain').length>0;
const manifest={environment,projectRef:projects[environment],gitSha:git('rev-parse','HEAD'),
 branch:git('branch','--show-current'),dirty,createdAt:new Date().toISOString(),
 lockfileSha256:createHash('sha256').update(readFileSync('package-lock.json')).digest('hex'),
 buildIdentifier:evidence.buildIdentifier??null,
 artifact:evidence.artifactPath?{sha256:createHash('sha256').update(readFileSync(evidence.artifactPath)).digest('hex'),path:evidence.artifactPath}:null,
 migrationVersions:evidence.migrationVersions??[],functionVersions:evidence.functionVersions??[],
 testResults:evidence.testResults??{},deploymentTimestamp:evidence.deploymentTimestamp??null,
 evidenceNote:'Test/deployment metadata is supplied evidence; artifact and source hashes are computed.',
 productionPromotionApproved:false};
if(output){
 if(existsSync(output))throw Error('Refusing to overwrite an existing release manifest.');
 if(dirty)throw Error('Refusing to stamp a release artifact from a dirty workspace. Review and commit its baseline first.');
 writeFileSync(output,JSON.stringify(manifest,null,2)+'\n');
}else console.log(JSON.stringify(manifest,null,2));
