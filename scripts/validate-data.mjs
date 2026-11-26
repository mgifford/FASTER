import {readFileSync} from 'node:fs';
import {join, dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {normalizeAIUsage, normalizeCodeCarbonRows} from '../src/resource-evidence.js';
import {validateCleerDataset, validateTokenIntensityDataset} from '../src/cleer-estimator.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const readText = relative => {
  if (!/^data\/[a-z0-9/_-]+\.(json|csv)$/.test(relative)) throw Error(`Invalid data file path: ${relative}`);
  return readFileSync(join(root,relative),'utf8');
};
const read = relative => JSON.parse(readText(relative));
const registry=read('data/presets.json');
if (!Array.isArray(registry.presets)||!registry.presets.length)throw Error('No review packs');
const presetIds=new Set();
for(const preset of registry.presets){
  if(!/^[a-z][a-z0-9-]+$/.test(preset.id)||presetIds.has(preset.id))throw Error(`Invalid or duplicate preset ${preset.id}`);
  presetIds.add(preset.id);
  if(!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(preset.version||''))throw Error(`Missing or invalid pack version in ${preset.id}`);
  const sources=read(preset.sources), questionsFile=read(preset.questions), rulesFile=read(preset.rules);
  const {questions}=questionsFile, {rules}=rulesFile;
  if([sources.version,questionsFile.version,rulesFile.version].some(v=>v!==preset.version))throw Error(`Pack version mismatch in ${preset.id}`);
  const areas=new Set(sources.reviewAreas.map(a=>a.id));
  if(areas.size!==sources.reviewAreas.length)throw Error(`Duplicate area ID in ${preset.id}`);
  if(preset.defaultAreas.some(a=>!areas.has(a)))throw Error(`Invalid default area in ${preset.id}`);
  const ids=new Set(), ruleIds=new Set();
  for(const q of questions){
    if(ids.has(q.id)||!areas.has(q.area)||typeof q.prompt!=='string'||!q.prompt.trim()||!q.why)throw Error(`Invalid question ${q.id} in ${preset.id}`);
    ids.add(q.id);
  }
  for(const r of rules){
    if(ruleIds.has(r.id)||!ids.has(r.questionId)||!Array.isArray(r.phrases)||!r.phrases.length||r.phrases.some(x=>typeof x!=='string'||!x.trim()))throw Error(`Invalid rule ${r.id} in ${preset.id}`);
    ruleIds.add(r.id);
  }
  if(![...ids].every(id=>rules.some(r=>r.questionId===id)))throw Error(`Unmapped question in ${preset.id}`);
  if(preset.kind==='w3c-aligned-starter'){
    if(sources.reviewAreas.filter(a=>a.formalW3CHorizontalArea===true).length!==5)throw Error('W3C starter must keep exactly five formal review areas');
    if(!sources.reviewAreas.find(a=>a.id==='sustainability'&&a.formalW3CHorizontalArea===false))throw Error('Sustainability must remain experimental');
  }
  console.log(`${preset.id} (${preset.version}): valid ${areas.size} areas, ${ids.size} questions, ${ruleIds.size} rules.`);
}

// Application metadata and version consistency.
const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
const appMeta=read('data/app-meta.json');
if(!/^\d+\.\d+\.\d+/.test(appMeta.version))throw Error('data/app-meta.json has no valid version');
if(appMeta.version!==pkg.version)throw Error(`app-meta version ${appMeta.version} does not match package version ${pkg.version}`);
if(typeof appMeta.revision!=='string'||!appMeta.revision)throw Error('app-meta revision is required');
console.log(`app ${appMeta.version} (${appMeta.revision}): metadata valid.`);

// Resource evidence schema and factor manifest.
read('data/resource/schema.json');
const manifest=read('data/resource/factor-manifest.json');
if(manifest.schema_version!=='1.0.0'||!Array.isArray(manifest.datasets)||!manifest.datasets.length)throw Error('Invalid resource factor manifest');
for(const dataset of manifest.datasets){
  if(!dataset.id||!dataset.kind||!dataset.license)throw Error(`Factor dataset ${dataset.id || '(unknown)'} is missing id, kind or license`);
  if(dataset.kind==='cleer-session'){
    if(dataset.bundled!==false)throw Error('CLEER data must not be bundled because its license is CC BY-NC 4.0');
    if(!dataset.source)throw Error('CLEER factor entry needs a source URL');
  }
  if(dataset.bundled&&dataset.path){
    if(dataset.kind==='token-intensity'){
      const text=readText(dataset.path);
      const validation=validateTokenIntensityDataset(JSON.parse(text),{rawText:text});
      if(!validation.ok)throw Error(`Bundled token-intensity dataset ${dataset.id} is invalid: ${validation.errors[0]}`);
    }
  }
}
console.log(`resource manifest: ${manifest.datasets.length} dataset(s), no bundled CLEER data.`);

// Synthetic examples must stay clearly synthetic and parseable.
const syntheticUsage=read('data/resource/examples/synthetic-ai-usage.json');
if(!Array.isArray(syntheticUsage)||!syntheticUsage.length)throw Error('Synthetic AI usage example is empty');
for(const record of syntheticUsage){
  const event=normalizeAIUsage(record,{reviewExecutionId:'rex-synthetic-validation',reviewId:'rv-synthetic-validation'});
  if(event.event_type!=='ai-usage'||event.tokens.basis!=='provider-reported')throw Error('Synthetic AI usage example did not normalize');
}
const csvText=readText('data/resource/examples/synthetic-codecarbon-emissions.csv');
const carbon=normalizeCodeCarbonRows(csvText,{reviewExecutionId:'rex-synthetic-validation'});
if(!carbon.events.length)throw Error('Synthetic CodeCarbon CSV did not import');
const cleerText=readText('data/resource/examples/synthetic-cleer-models.json');
const cleerValidation=validateCleerDataset(JSON.parse(cleerText),{rawText:cleerText});
if(!cleerValidation.ok)throw Error(`Synthetic CLEER-shaped fixture is invalid: ${cleerValidation.errors[0]}`);
console.log(`synthetic examples: ${syntheticUsage.length} AI record(s), ${carbon.events.length} CodeCarbon row(s), ${cleerValidation.metadata.model_count} CLEER-shaped model(s).`);
