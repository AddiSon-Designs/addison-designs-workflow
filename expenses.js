
let expenseReportTimer=null,expenseReportBusy=false,expenseReportAgain=false,expenseReportError='';
async function syncExpenseReport(){
 if(expenseReportBusy){expenseReportAgain=true;return}
 if(!remoteReady||profile?.role!=='admin')return;
 expenseReportBusy=true;
 try{await paymentReportRequest('sync_expenses');expenseReportError='';}
 catch(error){expenseReportError=error.message||'Expense spreadsheet sync needs a retry';console.warn('Expense report sync failed',error);}
 finally{expenseReportBusy=false;if(currentBoard==='Expenses')renderExpenses();if(expenseReportAgain){expenseReportAgain=false;queueExpenseReport()}}
}
function queueExpenseReport(){clearTimeout(expenseReportTimer);expenseReportTimer=setTimeout(syncExpenseReport,700)}
async function persistSharedExpenses(next,options={}){
 if(!remoteReady||!authSession||profile?.role!=='admin')throw new Error('Sign in as administrator to save expenses.');
 await ensureFreshCloudSession();
 const id=screenInventoryRecordId||screenInventoryJobId(profile.organization_id),before=new Map((data.expenses||[]).map(row=>[row.id,row])),incoming=new Map(next.map(row=>[row.id,row]));
 const remove=new Set(options.removeIds||[]);if(!options.mergeWithCurrent)for(const key of before.keys())if(!incoming.has(key))remove.add(key);
 const changed=next.filter(row=>!before.has(row.id)||JSON.stringify(before.get(row.id))!==JSON.stringify(row));
 for(let attempt=0;attempt<3;attempt++){
  const read=await supabaseClient.from('jobs').select('id,custom_fields,updated_at').eq('id',id).eq('organization_id',profile.organization_id).single();
  if(read.error)throw read.error;
  const current=read.data,rows=new Map((current.custom_fields?.expenses||[]).filter(row=>!remove.has(row.id)).map(row=>[row.id,row]));
  changed.forEach(row=>rows.set(row.id,row));const saved=[...rows.values()];
  const write=await supabaseClient.from('jobs').update({custom_fields:{...current.custom_fields,expenses:saved},updated_by:authSession.user.id}).eq('id',id).eq('organization_id',profile.organization_id).eq('updated_at',current.updated_at).select('id');
  if(write.error)throw write.error;
  if(write.data?.length){queueExpenseReport();return saved}
 }
 throw new Error('Expenses changed on another device. Refresh and retry.');
}

const expenseCategories=['Payroll','Taxes','Apparel','Building','Embroidery machine','Consumables','Licenses','Equipment','Utilities','Subscriptions'];
let expenseBusy=false;
function expenseMoney(value){return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(value)||0)}
function expenseJobLabel(job){const meta=job?.custom?.addisonOrder||{},order=meta.orderNumber||meta.orderId||job?.orderNumber||'',item=meta.item?.title||meta.item?.typeLabel||job?.title||job?.garment||job?.board||'Job';return [job?.customer||'Job',order?'Order '+order:'',item].filter(Boolean).join(' · ')}
function expenseJobs(){return (data.jobs||[]).filter(job=>!job.sourceJobId).slice().sort((a,b)=>expenseJobLabel(a).localeCompare(expenseJobLabel(b)))}
function openExpenses(){queueExpenseReport();currentBoard='Expenses';view='board';closeMobileNav();render();if(remoteReady)refreshCloudJobs().then(()=>{if(currentBoard==='Expenses')return consolidateExistingAutoOrderExpenses()}).then(()=>{if(currentBoard==='Expenses')render()}).catch(error=>console.warn('Could not consolidate existing order expenses',error))}
function renderJobExpensesSummary(root,job,orderLines,createSection){
 const lines=(orderLines||[job]).filter(line=>line&&!line.sourceJobId),jobIds=new Set(lines.map(line=>line.id)),orderId=lines[0]?.custom?.addisonOrder?.orderId,linked=(data.expenses||[]).filter(row=>jobIds.has(row.jobId)||(row.jobIds||[]).some(id=>jobIds.has(id))||(orderId&&row.orderId===orderId)).slice().sort((a,b)=>String(b.expenseDate||'').localeCompare(String(a.expenseDate||'')));
 const section=createSection('Expenses'),header=document.createElement('div');header.className='job-expense-header';
 const total=linked.reduce((sum,row)=>sum+(Number(row.amount)||0),0),totalLabel=document.createElement('strong');totalLabel.textContent='Total: '+expenseMoney(total);
 const add=document.createElement('button');add.type='button';add.className='btn';add.textContent='＋ Add expense';add.onclick=()=>openExpenseForm(null,job.id);header.append(totalLabel,add);section.appendChild(header);
 if(!linked.length){const empty=document.createElement('div');empty.className='job-expense-empty';empty.textContent='No expenses logged for this job yet.';section.appendChild(empty);return}
 const list=document.createElement('div');list.className='job-expense-list';
 linked.forEach(row=>{const item=document.createElement('div');item.className='job-expense-row';const info=document.createElement('div'),title=document.createElement('strong'),sub=document.createElement('small'),amount=document.createElement('strong');title.textContent=[row.expenseDate?fmtDate(row.expenseDate):'',row.vendor||'Expense'].filter(Boolean).join(' · ');sub.textContent=[row.category||'Other',row.notes||''].filter(Boolean).join(' · ');info.append(title,sub);if(row.receiptUrl){const link=document.createElement('a');link.href=row.receiptUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Receipt';link.className='job-expense-receipt';info.appendChild(link)}amount.textContent=expenseMoney(row.amount);item.append(info,amount);list.appendChild(item)});
 section.appendChild(list)
}
function normalizedCatalogText(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'')}
function normalizedCatalogSize(value){const size=normalizedCatalogText(value);return ({xxl:'2xl','2x':'2xl',xxxl:'3xl','3x':'3xl',xxxxl:'4xl','4x':'4xl',xxxxxl:'5xl','5x':'5xl'})[size]||size}
function catalogMoney(value){
 if(value==null||String(value).trim()==='')return NaN;
 const amount=Number(String(value).replace(/[$,\s]/g,''));
 return Number.isFinite(amount)&&amount>=0?amount:NaN
}
function catalogQuantityForSku(job,item,sku,skuColors){
 const colorRows=Array.isArray(item.colors)?item.colors:[],sizeRows=Array.isArray(item.sizes)?item.sizes:[];
 if(item.kind==='cap'){
  const target=normalizedCatalogText(sku.color),match=colorRows.find(row=>normalizedCatalogText(row.color)===target);
  return Number((match||(!target&&colorRows.length===1?colorRows[0]:null))?.quantity)||0
 }
 if(item.kind==='apparel'){
  const itemColor=normalizedCatalogText(item.color),skuColor=normalizedCatalogText(sku.color);
  if(itemColor&&skuColor&&itemColor!==skuColor&&skuColors.size>1)return 0;
  const target=normalizedCatalogSize(sku.size);
  return sizeRows.filter(row=>normalizedCatalogSize(row.size)===target).reduce((sum,row)=>sum+(Number(row.quantity)||0),0)
 }
 return Number(item.quantity||job?.quantity)||0
}
function autoJobExpenseAmount(job,item){
 const selected=item?.ssCatalog?.selectedSkus||[];if(!selected.length)return 0;
 const colors=item.colors||[],sizes=item.sizes||[];let total=0;
 const skuColors=new Set(selected.map(sku=>normalizedCatalogText(sku.color)).filter(Boolean));
 selected.forEach(sku=>{
  const unit=catalogMoney(sku.wholesaleCost??sku.customerPrice??sku.cost);if(!Number.isFinite(unit))return;
  total+=unit*catalogQuantityForSku(job,item,sku,skuColors)
 });
 return Math.round(total*100)/100
}
function catalogItemExpenseAmount(job,item,products){
 const list=Array.isArray(products)?products:[],meta=item?.ssCatalog||{},selected=meta.selectedSkus||[];
 const unit=product=>catalogMoney(product?.wholesaleCost??product?.customerPrice??product?.cost);
 const bySku=new Map(list.map(product=>[String(product.sku||'').trim().toLowerCase(),product]));
 const colors=Array.isArray(item.colors)?item.colors:[],sizes=Array.isArray(item.sizes)?item.sizes:[];
 let total=0;
 if(selected.length){
  const selectedColors=new Set(selected.map(row=>normalizedCatalogText(row.color)).filter(Boolean));
  selected.forEach(row=>{
   const product=bySku.get(String(row.sku||'').trim().toLowerCase()),cost=Number.isFinite(unit(product))?unit(product):catalogMoney(row.wholesaleCost??row.customerPrice??row.cost);
   if(!Number.isFinite(cost))return;
   total+=cost*catalogQuantityForSku(job,item,row,selectedColors)
  });
 }else if(item.kind==='cap'){
  const capSize=normalizedCatalogSize(item.capSize||'');
  colors.forEach(colorRow=>{
   const targetColor=normalizedCatalogText(colorRow.color),qty=Number(colorRow.quantity)||0;
   if(!targetColor||qty<=0)return;
   let matches=list.filter(product=>normalizedCatalogText(product.colorName)===targetColor);
   if(capSize)matches=matches.filter(product=>normalizedCatalogSize(product.sizeName)===capSize);
   else if(matches.length>1){const osfm=matches.filter(product=>['osfm','osfa','one size','os'].includes(String(product.sizeName||'').toLowerCase()));if(osfm.length)matches=osfm}
   if(matches.length===1&&Number.isFinite(unit(matches[0])))total+=unit(matches[0])*qty
  })
 }else if(item.kind==='apparel'){
  const targetColor=normalizedCatalogText(item.color),colorNames=[...new Set(list.map(product=>normalizedCatalogText(product.colorName)).filter(Boolean))];
  const colorIsUnique=!targetColor&&colorNames.length===1;
  if(targetColor||colorIsUnique){
   const wantedColor=targetColor||colorNames[0];
   sizes.forEach(sizeRow=>{
    const wantedSize=normalizedCatalogSize(sizeRow.size),qty=Number(sizeRow.quantity)||0;
    if(!wantedSize||qty<=0)return;
    const matches=list.filter(product=>normalizedCatalogText(product.colorName)===wantedColor&&normalizedCatalogSize(product.sizeName)===wantedSize);
    if(matches.length===1&&Number.isFinite(unit(matches[0])))total+=unit(matches[0])*qty
   })
  }
 }else{
  const qty=Number(item.quantity||job?.quantity)||0,first=list.find(product=>Number.isFinite(unit(product)));
  if(first)total=unit(first)*qty
 }
 return Math.round(total*100)/100
}
function catalogLookupDetails(item){
 const meta=item?.ssCatalog||{},model=String(meta.partNumber||item?.model||'').trim();
 const match=model.match(/\b[A-Za-z0-9-]{2,20}\b/g)||[];
 const partNumber=String(meta.partNumber||match.find(value=>/\d/.test(value))||'').trim();
 if(!/^[A-Za-z0-9-]{2,20}$/.test(partNumber))return null;
 const brandName=String(meta.brandName||item?.manufacturer||'').trim();
 let catalog=meta.catalog;
 if(!catalog)catalog=item?.kind==='cap'&&/richardson/i.test(brandName)?'richardson-cap':'apparel';
 if(!['apparel','richardson-cap'].includes(catalog))return null;
 return {catalog,brandName,partNumber}
}
const customerExpenseCatalogCache=new Map();
async function resolveCustomerItemCost(job,item,priorRow,{existingOnly=false}={}){
 if(priorRow?.amountEdited)return {amount:Number(priorRow.amount)||0,lookedUp:false};
 const stored=autoJobExpenseAmount(job,item);if(stored>0)return {amount:stored,lookedUp:false};
 if(existingOnly&&priorRow?.catalogLookupVersion===3&&priorRow?.catalogLookupAt&&Date.now()-Date.parse(priorRow.catalogLookupAt)<30*24*60*60*1000)return {amount:0,lookedUp:false};
 const lookup=catalogLookupDetails(item);
 if(!lookup||typeof ssCatalogRequest!=='function')return {amount:0,lookedUp:false};
 const cacheKey=[lookup.catalog,lookup.brandName.toLowerCase(),lookup.partNumber.toLowerCase()].join('|');
 try{
  let request=customerExpenseCatalogCache.get(cacheKey);
  if(!request){request=ssCatalogRequest({action:'products',catalog:lookup.catalog,brandName:lookup.brandName,partNumber:lookup.partNumber}).then(result=>Array.isArray(result.products)?result.products:[]);customerExpenseCatalogCache.set(cacheKey,request)}
  const products=await request,amount=catalogItemExpenseAmount(job,item,products);
  return {amount,lookedUp:true}
 }catch(error){
  console.warn('S&S cost lookup for customer expense failed',error);
  return {amount:0,lookedUp:true}
 }
}
function orderExpenseKey(job){return job?.custom?.addisonOrder?.orderId||'job:'+job?.id}
function autoExpenseRowsForJobs(jobs,rows){
 const ids=new Set(jobs.map(job=>job.id)),orderId=jobs[0]?.custom?.addisonOrder?.orderId;
 return rows.filter(row=>row.autoGenerated&&((row.orderId&&orderId&&row.orderId===orderId)||ids.has(row.jobId)||(row.jobIds||[]).some(id=>ids.has(id))||jobs.some(job=>row.id==='job-cost-'+job.id)))
}
async function ensureCustomerJobExpenses(jobsToCreate,{existingOnly=false}={}){
 const groups=new Map();
 (jobsToCreate||[]).filter(job=>job&&!job.sourceJobId&&job.custom?.addisonOrder?.item).forEach(job=>{const key=orderExpenseKey(job);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(job)});
 const rows=Array.isArray(data.expenses)?data.expenses.slice():[],additions=[],removeIds=new Set();
 for(const [key,jobs] of groups){
  const orderId=jobs[0].custom?.addisonOrder?.orderId||'',oldRows=autoExpenseRowsForJobs(jobs,rows);
  if(existingOnly&&!oldRows.length)continue;
  const canonicalId=orderId?'order-cost-'+orderId:'job-cost-'+jobs[0].id;
  const existingCanonical=rows.find(row=>row.id===canonicalId&&row.autoGenerated);
  const priorRows=existingCanonical?[existingCanonical]:oldRows;
  if(!priorRows.length&&!existingOnly&&rows.some(row=>row.id===canonicalId))continue;
  let total=0,catalogLookupAt=existingCanonical?.catalogLookupAt||priorRows.find(row=>row.catalogLookupAt)?.catalogLookupAt||'';
  for(const job of jobs){
   const item=job.custom.addisonOrder.item,prior=priorRows.find(row=>row.jobId===job.id)||existingCanonical;
   const resolved=await resolveCustomerItemCost(job,item,prior,{existingOnly});
   total+=resolved.amount;if(resolved.lookedUp)catalogLookupAt=new Date().toISOString()
  }
  total=Math.round(total*100)/100;
  const editedAmounts=priorRows.filter(row=>row.amountEdited||((Number(row.amount)||0)>0&&row.createdAt&&row.updatedAt&&row.createdAt!==row.updatedAt));
  const amount=editedAmounts.length?editedAmounts.reduce((sum,row)=>sum+(Number(row.amount)||0),0):total;
  const meta=jobs[0].custom.addisonOrder,items=jobs.map(job=>job.custom.addisonOrder.item),hasCatalogCost=total>0;
  const oldVendor=priorRows.find(row=>row.vendorEdited)?.vendor||priorRows.find(row=>row.vendor&&row.vendor!=='Supplier not entered')?.vendor||'';
  const oldCategory=priorRows.find(row=>row.categoryEdited)?.category||'';
  const supplier=items.find(item=>item.ssCatalog?.supplier)?.ssCatalog?.supplier||'S&S';
  const orderLabel=[meta.customer||jobs[0].customer||'Customer',meta.orderNumber?'Order '+meta.orderNumber:''].filter(Boolean).join(' · ');
  const old=existingCanonical||priorRows[0]||{};
  const row={...old,id:canonicalId,expenseDate:old.expenseDate||meta.orderDate||dateISO(new Date()),vendor:oldVendor||(hasCatalogCost?supplier:'Supplier not entered'),category:oldCategory||(items.every(item=>item.kind==='apparel'||item.kind==='cap')||jobs.every(job=>['Screen Print','DTF','Caps Pressed','Embroidery'].includes(job.board))?'Apparel':'Consumables'),amount,jobId:jobs[0].id,jobIds:jobs.map(job=>job.id),orderId:orderId||undefined,jobLabel:orderLabel||expenseJobLabel(jobs[0]),receiptUrl:old.receiptUrl||'',notes:old.notes&&old.notes!=='Auto-created from the customer job; enter the supplier and actual cost.'?old.notes:(hasCatalogCost?'Auto-created from S&S catalog costs across this order; review against the supplier invoice.':'Auto-created from the customer order; enter the supplier and actual cost.'),autoGenerated:true,amountEdited:editedAmounts.length>0||!!old.amountEdited,createdAt:old.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString(),createdBy:old.createdBy||authSession?.user?.id||'',updatedBy:authSession?.user?.id||'',catalogLookupAt:catalogLookupAt||undefined,catalogLookupVersion:catalogLookupAt?3:undefined};
  const stale=oldRows.filter(item=>item.id!==canonicalId);
  stale.forEach(item=>removeIds.add(item.id));
  const changed=!existingCanonical||stale.length||JSON.stringify({...existingCanonical,updatedAt:''})!==JSON.stringify({...row,updatedAt:''});
  if(changed)additions.push(row)
 }
 if(!additions.length&&!removeIds.size)return;
 const next=[...rows.filter(row=>!removeIds.has(row.id)),...additions];
 const saved=await persistSharedExpenses(next,{mergeWithCurrent:true,removeIds:[...removeIds]});data.expenses=saved
}
async function consolidateExistingAutoOrderExpenses(){
 const rows=Array.isArray(data.expenses)?data.expenses:[];
 const linked=rows.filter(row=>row.autoGenerated&&(row.orderId||String(row.id||'').startsWith('job-cost-')||row.jobId));
 if(!linked.length)return;
 const jobs=expenseJobs(),byId=new Map(jobs.map(job=>[job.id,job])),touchedKeys=new Set();
 linked.forEach(row=>{
  const linkedJobs=[row.jobId,...(row.jobIds||[])].filter(Boolean).map(id=>byId.get(id)).filter(job=>job?.custom?.addisonOrder?.item);
  linkedJobs.forEach(job=>touchedKeys.add(orderExpenseKey(job)));
  if(row.orderId)touchedKeys.add(row.orderId)
 });
 const candidates=jobs.filter(job=>job.custom?.addisonOrder?.item&&touchedKeys.has(orderExpenseKey(job)));
 if(candidates.length)await ensureCustomerJobExpenses(candidates,{existingOnly:true})
}

function renderExpenses(){
 const root=$('expensesView'),rows=Array.isArray(data.expenses)?data.expenses:[],query=String($('search').value||'').trim().toLowerCase(),jobs=new Map(expenseJobs().map(job=>[job.id,job]));
 const currentYear=new Date().getFullYear(),allYears=[...new Set(rows.map(row=>Number(String(row.expenseDate||'').slice(0,4))).filter(year=>Number.isInteger(year)&&year>1900))].sort((a,b)=>b-a),years=[...new Set([currentYear,...allYears])].sort((a,b)=>b-a),selectedYear=years.includes(Number(root.querySelector('#expenseYearSelect')?.value))?Number(root.querySelector('#expenseYearSelect').value):(allYears[0]||currentYear);
 const matches=row=>{const job=jobs.get(row.jobId),hay=[row.vendor,row.category,row.notes,row.receiptUrl,row.jobLabel,job?expenseJobLabel(job):'',row.orderId].join(' ').toLowerCase();return !query||hay.includes(query)};
 const yearRows=rows.filter(row=>matches(row)&&(!String(row.expenseDate||'')||Number(String(row.expenseDate).slice(0,4))===selectedYear)).slice().sort((a,b)=>String(b.expenseDate||'').localeCompare(String(a.expenseDate||''))||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
 const groups=new Map();yearRows.forEach(row=>{const key=String(row.expenseDate||'').slice(0,7)||'unknown';if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row)});
 const months=[...groups.keys()].sort((a,b)=>b.localeCompare(a)),monthLabel=key=>key==='unknown'?'Date not recorded':new Date(key+'-01T12:00:00').toLocaleDateString(undefined,{month:'long',year:'numeric'});
 const money=list=>expenseMoney(list.reduce((sum,row)=>sum+(Number(row.amount)||0),0));
 const renderMonth=(key,items)=>'<details class="history-month expense-month" data-month="'+esc(key)+'"><summary class="history-month-heading">'+esc(monthLabel(key))+' <span>'+items.length+' expense'+(items.length===1?'':'s')+' · '+money(items)+'</span></summary><div class="expense-table-wrap"><table class="completed-table expense-table"><thead><tr><th>Date</th><th>Vendor</th><th>Category</th><th>Customer / job</th><th>Amount</th><th>Receipt</th><th></th></tr></thead><tbody>'+items.map(row=>{const job=jobs.get(row.jobId);return '<tr><td>'+esc(row.expenseDate?fmtDate(row.expenseDate):'—')+'</td><td><strong>'+esc(row.vendor||'—')+'</strong>'+(row.notes?'<div class="expense-note">'+esc(row.notes)+'</div>':'')+'</td><td>'+esc(row.category||'Other')+'</td><td>'+esc(row.jobLabel|| (job?expenseJobLabel(job):'—'))+'</td><td>'+expenseMoney(row.amount)+'</td><td>'+(row.receiptUrl?'<a class="expense-receipt" href="'+esc(row.receiptUrl)+'" target="_blank" rel="noopener noreferrer">View</a>':'—')+'</td><td><div class="expense-actions"><button class="btn" type="button" data-expense-edit="'+esc(row.id)+'">Edit</button><button class="btn expense-delete" type="button" data-expense-delete="'+esc(row.id)+'">Delete</button></div></td></tr>'}).join('')+'</tbody></table></div></details>';
 const yearTotal=money(yearRows);
 const vendors=[...new Map(rows.map(row=>String(row.vendor||'').trim()).filter(value=>value&&value.toLowerCase()!=='supplier not entered').map(value=>[value.toLowerCase(),value])).values()].sort((a,b)=>a.localeCompare(b));
 root.innerHTML='<datalist id="expenseVendorSuggestions">'+vendors.map(value=>'<option value="'+esc(value)+'"></option>').join('')+'</datalist><div class="expense-toolbar"><strong>'+yearRows.length+' expense'+(yearRows.length===1?'':'s')+' · '+yearTotal+' total</strong><label for="expenseYearSelect">Year</label><select id="expenseYearSelect" class="history-year">'+years.map(year=>'<option value="'+year+'" '+(year===selectedYear?'selected':'')+'>'+year+'</option>').join('')+'</select><button type="button" class="btn" id="expenseRefresh">Refresh</button></div>'+(expenseReportError?'<div class="completed-empty">Spreadsheet sync needs a retry: '+esc(expenseReportError)+' <button type="button" class="btn" id="expenseReportRetry">Retry spreadsheet sync</button></div>':'')+(expenseBusy?'<div class="completed-empty">Saving expense…</div>':'')+(months.length?months.map(key=>renderMonth(key,groups.get(key))).join(''):'<div class="completed-empty">No expenses for '+selectedYear+'.</div>');
 if($('expenseReportRetry'))$('expenseReportRetry').onclick=syncExpenseReport;
 $('expenseYearSelect').onchange=renderExpenses;$('expenseRefresh').onclick=async()=>{await refreshCloudJobs();await syncExpenseReport()};
 root.querySelectorAll('[data-expense-edit]').forEach(button=>button.onclick=()=>openExpenseForm(rows.find(row=>row.id===button.dataset.expenseEdit)));
 root.querySelectorAll('[data-expense-delete]').forEach(button=>button.onclick=()=>deleteExpense(button.dataset.expenseDelete));
}
function openExpenseForm(expense,jobId){
 const current=expense||{},selectedJobId=jobId||current.jobId||'',categories=[...new Set(expenseCategories.concat(current.category?[current.category]:[]))];
 $('modalRoot').innerHTML='<div class="modal-backdrop" id="expenseBackdrop"><div class="modal expense-modal" role="dialog" aria-modal="true" aria-labelledby="expenseFormTitle"><form id="expenseForm"><div class="modalhead"><div><h2 id="expenseFormTitle">'+(expense?'Edit expense':'Add expense')+'</h2><div class="hint">Saved to the shared shop expense list</div></div><button type="button" class="close" id="expenseClose" aria-label="Close">×</button></div><div class="expense-form-grid"><label>Date<input name="expenseDate" type="date" required value="'+esc(current.expenseDate||dateISO(new Date()))+'"></label><label>Vendor<input name="vendor" list="expenseVendorSuggestions" required maxlength="120" placeholder="Store or supplier" value="'+esc(current.vendor||'')+'"></label><label>Category<select name="category" required><option value="" disabled '+(current.category?'':'selected')+'>Choose a category</option>'+categories.map(value=>'<option value="'+esc(value)+'" '+(current.category===value?'selected':'')+'>'+esc(value)+'</option>').join('')+'</select></label><label>Amount<input name="amount" type="number" min="'+(current.autoGenerated?'0':'0.01')+'" step="0.01" inputmode="decimal" required placeholder="0.00" value="'+(current.amount==null?'':esc(current.amount))+'"></label><label class="expense-receipt-field">Receipt link (optional)<input name="receiptUrl" type="url" placeholder="Paste a link to the receipt" value="'+esc(current.receiptUrl||'')+'"></label><label class="expense-notes-field">Notes<textarea name="notes" rows="3" maxlength="1000" placeholder="What was purchased or why">'+esc(current.notes||'')+'</textarea></label></div><div class="modalfoot"><button type="button" class="btn" id="expenseCancel">Cancel</button><div class="footright"><button type="submit" class="btn primary" id="expenseSave">'+(expense?'Save changes':'Save expense')+'</button></div></div></form></div></div>';
 const close=()=>closeModal();$('expenseClose').onclick=close;$('expenseCancel').onclick=close;$('expenseBackdrop').onclick=event=>{if(event.target.id==='expenseBackdrop')close()};
 $('expenseForm').onsubmit=event=>saveExpense(event,expense,selectedJobId);
 $('expenseForm').elements.vendor.focus();
}
async function persistSharedExpenses(expenses,{mergeWithCurrent=false,removeIds=[]}={}){
 if(!remoteReady||!profile||!authSession)throw new Error('Sign in to save expenses to the shared shop.');
 const board=boardRecord('Shop Work')||remoteBoardRows[0],stage=remoteStageRows.find(row=>row.board_id===board?.id&&/need to do/i.test(row.name))||remoteStageRows.find(row=>row.board_id===board?.id);
 if(!board||!stage)throw new Error('Shop Work needs a board and workflow stage before expenses can be saved.');
 const id=screenInventoryRecordId||screenInventoryJobId(profile.organization_id);
 const {data:existing,error:readError}=await supabaseClient.from('jobs').select('custom_fields').eq('id',id).eq('organization_id',profile.organization_id).maybeSingle();if(readError)throw readError;
 const storedExpenses=Array.isArray(existing?.custom_fields?.expenses)?existing.custom_fields.expenses:[],removed=new Set(removeIds),savedExpenses=mergeWithCurrent?(()=>{const merged=new Map(storedExpenses.filter(row=>!removed.has(row.id)).map(row=>[row.id,row]));expenses.forEach(row=>merged.set(row.id,row));return[...merged.values()]})():expenses;
 const fields={...(existing?.custom_fields||{}),appRecord:'screen_inventory_v1',screenInventory:existing?.custom_fields?.screenInventory||data.screenInventory||{},manufacturerOptions:existing?.custom_fields?.manufacturerOptions||data.manufacturerOptions||{apparel:[],cap:[]},customers:existing?.custom_fields?.customers||data.customers||[],expenses:savedExpenses};
 const payload={id,organization_id:profile.organization_id,board_id:board.id,stage_id:stage.id,sort_order:999999,title:'Shop screen inventory',customer:'',quantity:'0',garment:'',due_date:null,scheduled_date:null,production_area:'Shop Work',estimated_hours:1,ink_type:'',cap_decoration:'',leather_patch_color:'',thread_color:'',artwork_required:false,screen_setup:{front:[],back:[],combine:false},notes:'',invoice_status:'Not invoiced',custom_fields:fields,source_job_id:null,child_type:null,is_linked:false,mockup_path:null,created_by:authSession.user.id,updated_by:authSession.user.id};
 const {error}=await supabaseClient.from('jobs').upsert([payload],{onConflict:'id'});if(error)throw error;screenInventoryRecordId=id;return savedExpenses;
}
async function saveExpense(event,existing,selectedJobId=''){
 event.preventDefault();if(expenseBusy)return;
 const form=event.currentTarget,button=$('expenseSave'),values=new FormData(form),amount=Number(values.get('amount')),vendor=String(values.get('vendor')||'').trim(),category=String(values.get('category')||'');
 if(!vendor||!category||!Number.isFinite(amount)||amount<0||(!existing?.autoGenerated&&amount<=0)){toast('Enter a vendor and a valid amount.');return}
 const jobId=selectedJobId||existing?.jobId||null,job=jobId?expenseJobs().find(item=>item.id===jobId):null;
 const row={...(existing||{}),id:existing?.id||crypto.randomUUID(),expenseDate:String(values.get('expenseDate')||dateISO(new Date())),vendor,category,amount,amountEdited:!!existing?.autoGenerated&&(!!existing.amountEdited||Number(existing.amount)!==amount),vendorEdited:!!existing?.autoGenerated&&(!!existing.vendorEdited||existing.vendor!==vendor),categoryEdited:!!existing?.autoGenerated&&(!!existing.categoryEdited||existing.category!==category),jobId,jobLabel:job?expenseJobLabel(job):(existing?.jobLabel||''),receiptUrl:String(values.get('receiptUrl')||'').trim(),notes:String(values.get('notes')||'').trim(),createdAt:existing?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString(),createdBy:existing?.createdBy||authSession.user.id,updatedBy:authSession.user.id};
 const previous=Array.isArray(data.expenses)?data.expenses.slice():[],next=existing?previous.map(item=>item.id===row.id?row:item):[row,...previous];
 expenseBusy=true;window.addisonExpenseSaveInProgress=true;button.disabled=true;button.textContent='Saving…';
 try{data.expenses=await persistSharedExpenses(next);closeModal();render();toast(existing?'Expense updated':'Expense saved to the shared shop')}
 catch(error){toast('Expense not saved: '+(error.message||'Please try again.'));button.disabled=false;button.textContent=existing?'Save changes':'Save expense'}
 finally{expenseBusy=false;window.addisonExpenseSaveInProgress=false}
}
async function deleteExpense(id){
 const row=(data.expenses||[]).find(item=>item.id===id);if(!row)return;
 if(!confirm('Delete this expense?'))return;
 if(!remoteReady) {toast('Sign in before changing shared expenses.');return}
 const previous=data.expenses.slice(),next=previous.filter(item=>item.id!==id);
 expenseBusy=true;window.addisonExpenseSaveInProgress=true;render();
 try{await persistSharedExpenses(next);data.expenses=next;render();toast('Expense deleted')}
 catch(error){data.expenses=previous;render();toast('Expense not deleted: '+(error.message||'Please try again.'))}
 finally{expenseBusy=false;window.addisonExpenseSaveInProgress=false}
}
$('expensesBtn').onclick=openExpenses;$('createExpenseBtn').onclick=()=>openExpenseForm();
