const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const router = require('../ai-router.js');
const server = readFileSync(join(__dirname, '../server.js'), 'utf8');

function withEnv(values, fn) {
  const old = {};
  for (const [key, value] of Object.entries(values)) {
    old[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try { return fn(); }
  finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('AI router supports multiple Gemini keys without duplicating the legacy key', () => {
  withEnv({
    GEMINI_API_KEY: 'key-a',
    GEMINI_API_KEYS: 'key-a,key-b,key-c',
    GEMINI_MODEL: 'gemini-3.5-flash-lite',
    GEMINI_MODELS: undefined,
    AI_PROVIDERS_JSON: '[]',
    OPENAI_API_KEY: undefined,
    OPENAI_MODEL: undefined
  }, () => {
    const providers = router.buildProviders();
    assert.equal(providers.length, 3);
    assert.deepEqual(providers.map(p => p.name), ['gemini-1', 'gemini-2', 'gemini-3']);
    assert.ok(providers.every(p => p.model === 'gemini-3.5-flash-lite'));
  });
});

test('accidental comma-separated legacy GEMINI_MODEL still activates both models for every key', () => {
  withEnv({
    GEMINI_API_KEY: undefined,
    GEMINI_API_KEYS: 'key-a,key-b,key-c,key-d',
    GEMINI_MODEL: 'gemini-3.5-flash-lite, gemini-3.5-flash-lite,gemini-3.1-flash-lite',
    GEMINI_MODELS: undefined,
    OPENAI_API_KEY: undefined,
    OPENAI_MODEL: undefined,
    AI_PROVIDERS_JSON: '[]'
  }, () => {
    const providers = router.buildProviders();
    assert.equal(providers.length, 8);
    assert.deepEqual(providers.map(p => p.model), [
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'
    ]);
    assert.ok(providers.every(p => !p.model.includes(',')));
  });
});

test('one Gemini API key rotates across both Flash-Lite models without duplicate requests', () => {
  withEnv({
    GEMINI_API_KEY: 'one-key',
    GEMINI_API_KEYS: undefined,
    GEMINI_MODEL: 'gemini-3.5-flash-lite',
    GEMINI_MODELS: 'gemini-3.5-flash-lite,gemini-3.1-flash-lite',
    AI_PROVIDERS_JSON: '[]',
    OPENAI_API_KEY: undefined,
    OPENAI_MODEL: undefined
  }, () => {
    const providers = router.buildProviders();
    assert.equal(providers.length, 2);
    assert.deepEqual(providers.map(p => p.model), [
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'
    ]);
    assert.deepEqual(providers.map(p => p.name), ['gemini-1-model-1', 'gemini-1-model-2']);
    assert.ok(providers.every(p => p.key === 'one-key'));
    assert.deepEqual(router.getStatus(), providers.map(({ name, type, model }) => ({ name, type, model })));
    assert.ok(router.getStatus().every(p => !Object.hasOwn(p, 'key')));
  });
});

test('multiple keys share both models and duplicate model IDs are deduplicated', () => {
  withEnv({
    GEMINI_API_KEY: 'key-a',
    GEMINI_API_KEYS: 'key-a,key-b',
    GEMINI_MODEL: 'unused-fallback',
    GEMINI_MODELS: 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.5-flash-lite',
    AI_PROVIDERS_JSON: '[]',
    OPENAI_API_KEY: undefined,
    OPENAI_MODEL: undefined
  }, () => {
    const providers = router.buildProviders();
    assert.equal(providers.length, 4);
    assert.deepEqual(providers.map(p => p.model), [
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'
    ]);
    assert.deepEqual(providers.map(p => p.name), [
      'gemini-1-model-1', 'gemini-1-model-2', 'gemini-2-model-1', 'gemini-2-model-2'
    ]);
  });
});

test('AI router ignores all configured non-Lite and OpenAI-compatible providers', () => {
  withEnv({
    GEMINI_API_KEY: 'gemini-key',
    GEMINI_API_KEYS: '',
    GEMINI_MODEL: 'gemini-3.5-flash-lite',
    GEMINI_MODELS: undefined,
    OPENAI_API_KEY: 'openai-key',
    OPENAI_MODEL: 'openai-test',
    OPENAI_BASE_URL: 'https://api.example.com/v1/',
    AI_PROVIDERS_JSON: JSON.stringify([
      { name: 'fast-a', type: 'openai-compatible', baseUrl: 'https://one.example/v1', apiKey: 'a', model: 'model-a' },
      { name: 'fast-b', type: 'openai-compatible', baseUrl: 'https://two.example/v1', apiKey: 'b', model: 'model-b' }
    ])
  }, () => {
    const providers = router.buildProviders();
    assert.deepEqual(providers.map(p => p.name), ['gemini-1']);
    assert.ok(providers.every(p => router.isLiteModel(p.model)));
  });
});

test('round-robin routes across Gemini models, not just API keys', () => {
  withEnv({
    GEMINI_API_KEY: 'only-key',
    GEMINI_API_KEYS: undefined,
    GEMINI_MODELS: 'gemini-3.5-flash-lite,gemini-3.1-flash-lite',
    AI_PROVIDER_STRATEGY: 'round-robin',
    OPENAI_API_KEY: undefined,
    OPENAI_MODEL: undefined,
    AI_PROVIDERS_JSON: '[]'
  }, () => {
    const providers = router.buildProviders();
    const first = router.orderedProviders(providers);
    const second = router.orderedProviders(providers);
    assert.notEqual(first[0].model, second[0].model);
    assert.deepEqual(new Set(providers.map(p => p.model)), new Set([
      'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'
    ]));
  });
});

test('recent model activity includes successes and sanitized HTTP failures without credentials', () => {
  const provider = { name: 'gemini-1-model-2', model: 'gemini-3.1-flash-lite', key: 'PRIVATE_KEY' };
  router.recordAttempt(provider, 'failed', new Error('HTTP 429: PRIVATE_ERROR_BODY'));
  router.recordAttempt(provider, 'success');
  const recent = router.getRecentActivity();
  assert.deepEqual(recent.slice(-2).map(x => x.outcome), ['failed', 'success']);
  assert.equal(recent.at(-2).httpStatus, 429);
  assert.equal(recent.at(-1).model, 'gemini-3.1-flash-lite');
  assert.doesNotMatch(JSON.stringify(recent), /PRIVATE_KEY|PRIVATE_ERROR_BODY/);
  const changed = router.getRecentActivity();
  changed.at(-1).outcome = 'mutated';
  assert.equal(router.getRecentActivity().at(-1).outcome, 'success');
});

test('Dongtian multimodal generation shares the same rotation and records actual attempts', () => {
  const dongtian = readFileSync(join(__dirname, '../dongtian-api.js'), 'utf8');
  assert.match(dongtian, /aiRouter\.orderedProviders\(aiRouter\.buildProviders\(\)\)/);
  assert.match(dongtian, /aiRouter\.recordAttempt\(provider, 'success'\)/);
  assert.match(dongtian, /aiRouter\.recordAttempt\(provider, 'failed', error\)/);
  assert.match(server, /recent: aiRouter\.getRecentActivity\(\)/);
  assert.match(server, /provider: routed\.provider, model: routed\.model/);
});

test('router safely extracts JSON from fenced or prefixed model output', () => {
  assert.equal(router.extractJsonText('```json\n{"ok":true}\n```'), '{"ok":true}');
  assert.equal(router.extractJsonText('Answer: {"ok":true} done'), '{"ok":true}');
});

test('all server AI features use the shared router and expose safe status metadata', () => {
  assert.match(server, /const aiRouter = require\('\.\/ai-router'\);/);
  assert.match(server, /app\.get\('\/api\/ai-status'/);
  assert.match(server, /aiRouter\.getStatus\(\)/);
  const report = readFileSync(join(__dirname, '../question-report-api.cjs'), 'utf8');
  assert.ok((server.match(/aiRouter\.generateJSON\(/g) || []).length >= 2);
  assert.match(report, /generate = aiRouter\.generateJSON/);
  assert.doesNotMatch(server, /model\.generateContent\(/);
  assert.doesNotMatch(server, /GoogleGenerativeAI/);
});

test('all task routes are Lite-only, and direct calls reject non-Lite before network', async () => {
  withEnv({GEMINI_API_KEY:'lite-policy-key',GEMINI_API_KEYS:undefined,GEMINI_MODELS:'gemini-3.6-flash,gemini-3.1-flash-lite',AI_PROVIDERS_JSON:'[]'},()=>{
    assert.deepEqual(router.buildProviders().map(p=>p.model),['gemini-3.1-flash-lite']);
    for(const task of Object.keys(router.TASK_MODELS)) assert(router.buildTaskProviders(task).every(p=>router.isLiteModel(p.model)));
  });
  assert.deepEqual(router.geminiThinkingConfig('gemini-3.1-flash-lite','MINIMAL'),{thinkingLevel:'MINIMAL'});
  assert.throws(()=>router.geminiThinkingConfig('gemini-3.6-flash'),/Only Gemini Flash-Lite/);
  await assert.rejects(router.requestGeminiHigh({type:'gemini',model:'gemini-3.6-flash',key:'blocked'},'test'),/Only Gemini Flash-Lite/);
});
test('no Lite key means fail closed even if legacy provider credentials are configured',()=>{
  withEnv({GEMINI_API_KEY:undefined,GEMINI_API_KEYS:undefined,OPENAI_API_KEY:'legacy',OPENAI_MODEL:'gpt-test'},()=>{
    assert.deepEqual(router.buildProviders(),[]);
    assert.deepEqual(router.buildTaskProviders('quiz-escalate'),[]);
  });
});

test('Lite REST sends requested reasoning level and image payload without invoking another provider', async t=>{
  const names=['GEMINI_API_KEY','GEMINI_API_KEYS','GEMINI_MODELS','GEMINI_MODEL'];
  const old=Object.fromEntries(names.map(k=>[k,process.env[k]]));
  t.after(()=>{for(const k of names)old[k]===undefined?delete process.env[k]:process.env[k]=old[k];});
  process.env.GEMINI_API_KEY='thinking-fixture-key';delete process.env.GEMINI_API_KEYS;process.env.GEMINI_MODELS='gemini-3.1-flash-lite';
  const seen=[];
  t.mock.method(global,'fetch',async(url,init)=>{
    assert.match(url,/\/models\/gemini-3\.[15]-flash-lite:generateContent$/);
    seen.push(JSON.parse(init.body));
    return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"ok":true}'}]}}]})};
  });
  for(const thinkingLevel of ['MINIMAL','LOW','MEDIUM','HIGH']) {
    const answer=await router.generateJSON('mock exercise',{task:'quiz-generate',thinkingLevel});
    assert.equal(answer.data.ok,true);
  }
  await router.requestGeminiHigh({type:'gemini',name:'fixture',model:'gemini-3.1-flash-lite',key:'thinking-fixture-key'},'image fixture',[{mimeType:'image/png',data:'fixture'}],{thinkingLevel:'MEDIUM'});
  assert.deepEqual(seen.map(x=>x.generationConfig.thinkingConfig.thinkingLevel),['MINIMAL','LOW','MEDIUM','HIGH','MEDIUM']);
  assert.deepEqual(seen[4].contents[0].parts[1].inlineData,{mimeType:'image/png',data:'fixture'});
});
