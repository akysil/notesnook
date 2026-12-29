const {test,expect}=require('@playwright/test');
if(process.platform==="darwin") test.use({channel:"chrome",headless:true});
for(const kind of ['paragraph','numbered list','regular scroll','range','invalid']) test(kind,async({page})=>{
  page.on('pageerror',e=>console.log(e.message));
  await page.addInitScript(()=>{
    window.__PLATFORM__='android';
    window.ReactNativeWebView={postMessage(json){
      const {type,value,noteId,resolverId}=JSON.parse(json);
      if(type==='editor-events:save-scroll'){
        const session=JSON.parse(localStorage.getItem(noteId)||'{}');
        localStorage.setItem(noteId, JSON.stringify({...session,...value}));
      }
      if(type==='editor-event:content'){
        localStorage.setItem('html:'+noteId,value.html);
        window.pendingResolvers[resolverId]?.(true);
      }
    }};
  });
  await page.goto('/');
  async function open(noteId){
    await page.locator('.ProseMirror').last().waitFor();
    await page.evaluate(noteId=>{
      const tabId=tabStore.getState().currentTab;
      const session={noteId,...JSON.parse(localStorage.getItem(noteId)||'{}')};
      tabStore.setState({tabs:[{id:tabId,session}]});
      const data=localStorage.getItem('html:'+noteId)||'<p>'+noteId+'</p>'+Array.from({length:65},(_,i)=>'<p>Paragraph '+i+'</p><ol><li><p>Entry '+i+'</p></li></ol>').join('');
      document.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type:'native:html',tabId,value:{data,...session}})}));
    },noteId);
    await expect(page.locator('.ProseMirror').last()).toContainText(noteId);
    await page.waitForTimeout(800);
  }
  async function edit(id,line){
    await open(id);
    const target=page.getByText(line,{exact:true});
    await target.click();
    await page.keyboard.type('edited');
    await page.waitForFunction(id=>localStorage.getItem('html:'+id)?.includes('edited') && JSON.parse(localStorage.getItem(id)||'{}').selection,id);
    await page.waitForTimeout(500);
    return page.evaluate(id=>JSON.parse(localStorage.getItem(id)),id);
  }
  const id=kind==='regular scroll'?'regular':'archived';
  const saved=await edit(id,kind==='numbered list'?'Entry 47':'Paragraph 40');
  await page.reload();
  const other=await edit('other','Paragraph 13');
  expect(saved.scrollTop).toBeGreaterThan(other.scrollTop);
  if(kind==='range'||kind==='invalid'){
    saved.selection=kind==='range'?{from:1120,to:1125}:{from:99999,to:99999};
    await page.evaluate(({id,saved})=>localStorage.setItem(id,JSON.stringify(saved)),{id,saved});
  }
  await open(id);
  const actual=await page.evaluate(()=>{
    const {from,to}=editors[tabStore.getState().currentTab].state.selection;
    return {selection:{from,to},scrollTop:document.querySelector('#editor-container-scroller').scrollTop};
  });
  console.log({kind,saved,other,actual});
  expect(actual.scrollTop).toBe(saved.scrollTop);
  if(kind==='invalid')expect(actual.selection).toEqual({from:1,to:1});
  else if(kind!=='regular scroll') expect(actual.selection).toEqual(saved.selection);
});
