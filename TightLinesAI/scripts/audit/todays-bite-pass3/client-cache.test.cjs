const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');const ts=require('typescript');
const version=fs.readFileSync('supabase/functions/_shared/conditionModelVersion.ts','utf8').match(/CONDITION_MODEL_VERSION = "([^"]+)"/)[1];
function load(file,privateExports=[],overrides={}){
 const entries=new Map();const storage={getItem:async k=>entries.get(k)??null,setItem:async(k,v)=>entries.set(k,v),removeItem:async k=>entries.delete(k),getAllKeys:async()=>[...entries.keys()],multiRemove:async keys=>keys.forEach(k=>entries.delete(k))};
 const source=fs.readFileSync(file,'utf8')+'\n'+privateExports.map(k=>`export { ${k} };`).join('\n');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const exports={};const mocks={'@react-native-async-storage/async-storage':storage,'../supabase/functions/_shared/conditionModelVersion':{CONDITION_MODEL_VERSION:version},'./supabase':{},'./howFishingRebuildContracts':{},'./forecastSnapshot':{},'../supabase/functions/_shared/forecastHorizon':{},'./recommenderContracts':{DAILY_PICKS_SESSION_ENGINE_VERSION:'recommender_daily_picks_2x2_sessionv1_goalv3'},...overrides};
 vm.runInNewContext(code,{exports,require:name=>{if(!(name in mocks))throw Error(name);return mocks[name];},process:{env:{}},Date,Map,encodeURIComponent,console,setTimeout,clearTimeout});
 return {api:exports,entries};
}
test('report caches reject the old namespace and round-trip current reports with owner isolation',async()=>{
 const {api,entries}=load('lib/howFishing.ts');const context='freshwater_lake_pond';const date='2026-11-01';
 const bundle={engine_context:context,cache_expires_at:'2099-01-01T00:00:00Z',report:{location:{timezone:'America/New_York'}}};
 entries.set(`how_fishing_forecast_v4_owner_30.000_-84.000_${date}_${context}`,JSON.stringify({lat:30,lon:-84,bundle,cache_expires_at:bundle.cache_expires_at}));
 assert.equal(await api.getCachedForecastRebuild(30,-84,date,[context],'owner'),null);
 await api.setCachedForecastRebuild(30,-84,date,{contexts:[context],reports:{[context]:bundle},cache_expires_at:bundle.cache_expires_at},'owner');
 assert.deepEqual(JSON.parse(JSON.stringify(await api.getCachedForecastRebuild(30,-84,date,[context],'owner'))),{[context]:bundle});
 assert.equal(await api.getCachedForecastRebuild(30,-84,date,[context],'other'),null);
 assert.ok([...entries.keys()].some(k=>k.includes(version)));
 await api.clearHowFishingReportCaches();assert.equal(entries.size,0);
});
test('forecast cache revision isolates old chips, subscription range and snapshot requirement',()=>{
 const {api}=load('lib/forecastScores.ts',['cacheKey']);
 const key=api.cacheKey(30,-84);assert.ok(key.startsWith('forecast_scores_v11_'+version));
 assert.notEqual(key,api.cacheKey(30,-84,{maxDayOffset:2,includeSnapshotEnv:true}));
 assert.notEqual(key,api.cacheKey(30,-84,{maxDayOffset:6,includeSnapshotEnv:false}));
});
test('recommendation cache revision isolates prior model, owner and variants without changing DB session identity',()=>{
 const {api}=load('lib/recommender.ts',['cacheKey']);
 const req={latitude:30,longitude:-84,state_code:'FL',species:'largemouth_bass',context:'freshwater_lake_pond',water_clarity:'clear',recommendation_goal:'all_purpose',target_date:'2026-11-01',env_data:{timezone:'UTC'}};
 const key=api.cacheKey(req,'A','owner');assert.ok(key.includes(version));
 assert.notEqual(key,api.cacheKey(req,'B','owner'));assert.notEqual(key,api.cacheKey(req,'A','other'));
 assert.ok(key.startsWith('recommender_daily_picks_2x2_sessionv1_goalv3'));
});
test('Home report average and six-day forecast preserve both score endpoints',()=>{
 const {api}=load('lib/forecastScores.ts');
 const freshwater={freshwater_lake_pond:0,freshwater_river:100,coastal:100,coastal_flats_estuary:0};
 assert.equal(api.meanDayScore(freshwater,false),api.averageConditionScores([0,100]));
 assert.equal(api.meanDayScore(freshwater,true),api.averageConditionScores([0,100,100,0]));
 assert.equal(api.formatScoreDisplay(0),'0');
 assert.equal(api.formatScoreDisplay(100),'10');
});

test('live picks cross scoring revisions while their cache and response contracts stay strict', async () => {
 const contracts = load('lib/recommenderContracts.ts', [], {
  './generated/recommenderStateSpecies': {STATE_SPECIES_CONTEXTS: {}},
 }).api;
 const expiry = '2099-01-02T00:00:00.000Z';
 const pick = {id: 'bait', why_chosen: 'seasonal', how_to_fish: 'slow'};
 const live = {
  condition_model_version: 'bite_conditions_2026_09_v1',
  feature: contracts.DAILY_PICKS_RESPONSE_FEATURE,
  engine_version: contracts.DAILY_PICKS_RESPONSE_VERSION,
  recommendation_goal: 'all_purpose',
  cache_expires_at: expiry,
  picks: {lure_of_the_day: pick, honorable_lure: pick, fly_of_the_day: pick, honorable_fly: pick},
  scenario_summary: {activity_level: 'moderate', surface_daily_gate: 'closed', confidence: 'high', color_palette_theme: 'natural'},
  recommendation_session: {
   variant: 'A', available_variants: ['A'], local_date: '2099-01-01',
   locked_until: expiry, can_refresh: true, refreshes_remaining: 1,
  },
 };
 let response = live;
 let requests = 0;
 const {api, entries} = load('lib/recommender.ts', [], {
  './recommenderContracts': contracts,
  './supabase': {
   getValidAccessToken: async () => 'test-token',
   invokeEdgeFunction: async () => { requests++; return response; },
  },
  '../store/authStore': {useAuthStore: {getState: () => ({user: {id:'owner'}})}},
 });
 const params = {
  latitude: 42, longitude: -84, state_code: 'MI', species: 'largemouth_bass',
  context: 'freshwater_lake_pond', water_clarity: 'clear',
  env_data: {timezone:'UTC'}, target_date: '2099-01-01',
 };
 assert.equal(await api.fetchRecommendation(params), live);
 assert.equal(entries.size, 0);
 response = {...live, engine_version: 'incompatible-contract'};
 await assert.rejects(api.fetchRecommendation(params), /Unexpected recommender response shape/);
 response = {...live, condition_model_version: version};
 assert.equal(await api.fetchRecommendation(params), response);
 assert.equal(entries.size, 1);
 assert.equal(await api.fetchRecommendation(params), response);
 assert.equal(requests, 3);
});
