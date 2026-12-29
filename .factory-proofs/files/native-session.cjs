const fs = require('node:fs');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const fromRoot = createRequire(process.cwd()+'/package.json');
const ts = fromRoot('typescript');
const mobile = createRequire(process.cwd()+'/apps/mobile/package.json');
const native = 'apps/mobile/app/screens/editor/tiptap/';
const web = 'packages/editor-mobile/src/';
const read = path => fs.readFileSync(path,'utf8');
function execute(src, scope, result, jsx=false) {
  const code = ts.transpileModule(src,{fileName:jsx?'probe.tsx':'probe.ts',compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText;
  return Function(...Object.keys(scope),'exports',code+'\nreturn '+result)(...Object.values(scope),{});
}
function block(file, start, end){
  const src=read(file), a=src.indexOf(start), b=src.indexOf(end,a);
  assert(a>=0 && b>a, start);
  return src.slice(a,b);
}
const backing=new Map();
const kv={
  getString:key=>backing.get(key),
  setString:(key,v)=>backing.set(key,v),
  getMap:key=>JSON.parse(backing.get(key)||'null'),
  setMap:(key,v)=>backing.set(key,JSON.stringify(v))
};
class MMKVLoader {withInstanceID(){return this} disableIndexing(){return this} initialize(){return kv}}
let sequence=0;
const getId=()=>String(++sequence);
const modules={
 '@notesnook/core':{getId},'react-native-mmkv-storage':{MMKVLoader},
 '../../../common/database/mmkv':{MMKV:kv},'./utils':{editorController:{}}
};
const loadModule=file=>execute(read(file),{require:name=>modules[name]|| (name.startsWith('zustand')?mobile(name):{})},'exports');
modules['@notesnook/common']=loadModule('packages/common/src/utils/tab-session-history.ts');
const {EditorEvents}=loadModule(web+'utils/editor-events.ts');
const {NativeEvents}=loadModule(web+'utils/native-events.ts');
const ref=current=>({current}), noop=()=>{}, useCallback=fn=>fn;
const a={id:'A',archived:true,title:'Archive',contentId:'a'}, b={id:'B',archived:false,title:'Regular',contentId:'b'};
const position={scrollTop:2636,selection:{from:1129,to:1129}};
function boot(){
 const {useTabStore}=loadModule(native+'use-tab-store.ts');
 const active=()=>useTabStore.getState(), id=active().currentTab;
 const tabRef=ref(active().getTab(id));
 useTabStore.subscribe(()=>tabRef.current=active().getTab(id));
 let pending, hold, html, inTransit, queue=false;
 const timers=ref({scroll:null}), editors={[id]:{state:{selection:{from:370,to:370}}}};
 const scope={useTabStore,EditorEvents,NativeEvents,useCallback,editor:{},onBackPress:noop,eSendEvent:noop,
   state:ref({ready:true}),lastTabFocused:ref(id),fluidTabsRef:ref(null),currentLoadingNoteId:ref(),
   currentContents:ref({}),currentNotes:ref({}),saveCount:ref({}),lastContentChangeTime:ref({}),
   blockIdRef:ref(),editorSessionHistory:{newSession:noop},commands:{setStatus:noop,setLoading:noop,setTags:noop,setSettings:noop},
   db:{vaults:{itemExists:()=>false},content:{get:async key=>{if(hold)await hold;return {data:'<p>'+key+'</p>'}}}},
   isDeleted:()=>false,isEncryptedContent:()=>false,reset:noop,overlay:noop,theme:{},getFormattedDate:noop,
   loadNoteMutex:{runExclusive:fn=>pending=fn()},postMessage:(type,value)=>{if(type===NativeEvents.html)html=value},
   tabRef,timers,editors,hasRestored:ref(true),noteStateUpdateTimer:ref(null)};
 const receive=execute(block(native+'use-editor-events.tsx','const onMessage = useCallback(', '  return onMessage;'),scope,'onMessage',true);
 const deliver=()=>receive({nativeEvent:{data:JSON.stringify(inTransit)}});
 scope.post=(type,value,tabId,noteId)=>{inTransit={type,value,tabId,noteId};if(!queue)deliver()};
 const scroll=execute(block(web+'hooks/useEditorController.ts','const scroll = useCallback(','  const onUpdate ='),scope,'scroll');
 const select=execute('const obj={'+block(web+'components/editor.tsx','onSelectionUpdate: () => {','      onCreate()')+'}',scope,'obj.onSelectionUpdate');
 const open=execute(block(native+'use-editor.ts','const loadContent = useCallback(','  const onSyncComplete ='),scope,'loadNote');
 const load=async item=>{open({item});await pending;return html};
 return {load,active,save:()=>scope.post(EditorEvents.saveScroll,position,id,'A'),
  async race(mode){
   await load(b);
   queue=mode==='bridge';
   if(mode==='selection')select();
   else scroll({currentTarget:{scrollTop:735}});
   if(queue)await new Promise(resolve=>setTimeout(resolve,350));
   let release;
   hold=new Promise(resolve=>release=resolve);
   const reopened=load(a);
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(active().getCurrentNoteId(),'A');
   if(queue)await deliver();
   else await new Promise(resolve=>setTimeout(resolve,350));
   release();
   return reopened;
  }};
}
(async()=>{
 const mode=process.argv[2];
 const first=boot();await first.load(a);first.save();
 const second=boot();
 assert.equal(second.active().getCurrentNoteId(),a.id);
 const result=mode==='normal'?(await second.load(b),await second.load(a)):await second.race(mode);
 console.log({mode,archived:a.archived,expected:position,received:result});
 assert.equal(result.scrollTop,position.scrollTop);
 assert.deepEqual(result.selection,position.selection);
})().catch(e=>{console.error(e);process.exitCode=1});
