const expenseCategories=['Payroll','Taxes','Apparel','Building','Embroidery machine','Consumables','Licenses','Equipment','Utilities','Subscriptions','Other'];
let expenseBusy=false;
function expenseMoney(value){return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(value)||0)}
function expenseJobLabel(job){const meta=job?.custom?.addisonOrder||{},order=meta.orderNumber||meta.orderId||job?.orderNumber||'',item=meta.item?.title||meta.item?.typeLabel||job?.title||job?.garment||job?.board||'Job';return [job?.customer||'Job',order?'Order '+order:'',item].filter(Boolean).join(' · ')}
function expenseJobs(){return (data.jobs||[]).filter(job=>!job.sourceJobId).slice().sort((a,b)=>expenseJobLabel(a).localeCompare(expenseJobLabel(b)))}
function openExpenses(){currentBoard='Expenses';view='board';closeMobileNav();render();if(remoteReady)refreshCloudJobs()}
function renderJobExpensesSummary(root,job,orderLines,createSection){
 const jobIds=new Set((orderLines||[job]).filter(line=>line&&!line.sourceJobId).map(line=>line.id)),linked=(data.expenses||[]).filter(row=>jobIds.has(row.jobId)).slice().sort((a,b)=>String(b.expenseDate||'').localeCompare(String(a.expenseDate||'')));
 const section=createSection('Expenses'),header=document.createElement('div');header.className='job-expense-header';
 const total=linked.reduce((sum,row)=>sum+(Number(row.amount)||0),0),totalLabel=document.createElement('strong');totalLabel.textContent='Total: '+expenseMoney(total);
 const add=document.createElement('button');add.type='button';add.className='btn';add.textContent='＋ Add expense';add.onclick=()=>openExpenseForm(null,job.id);header.append(totalLabel,add);section.appendChild(header);
 if(!linked.length){const empty=document.createElement('div');empty.className='job-expense-empty';empty.textContent='No expenses logged for this job yet.';section.appendChild(empty);return}
 const list=document.createElement('div');list.className='job-expense-list';
 linked.forEach(row=>{const item=document.createElement('div');item.className='job-expense-row';const info=document.createElement('div'),title=document.createElement('strong'),sub=document.createElement('small'),amount=document.createElement('strong');title.textContent=[row.expenseDate?fmtDate(row.expenseDate):'',row.vendor||'Expense'].filter(Boolean).join(' · ');sub.textContent=[row.category||'Other',row.notes||''].filter(Boolean).join(' · ');info.append(title,sub);if(row.receiptUrl){const link=document.createElement('a');link.href=row.receiptUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Receipt';link.className='job-expense-receipt';info.appendChild(link)}amount.textContent=expenseMoney(row.amount);item.append(info,amount);list.appendChild(item)});
 section.appendChild(list)
}
function renderExpenses(){
 const root=$('expensesView'),rows=Array.isArray(data.expenses)?data.expenses:[],query=String($('search').value||'').trim().toLowerCase(),jobs=new Map(expenseJobs().map(job=>[job.id,job]));
 const now=new Date(),month=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0'),year=String(now.getFullYear());
 const sum=list=>list.reduce((total,item)=>total+(Number(item.amount)||0),0),monthTotal=sum(rows.filter(row=>String(row.expenseDate||'').slice(0,7)===month)),yearTotal=sum(rows.filter(row=>String(row.expenseDate||'').slice(0,4)===year));
 const filtered=rows.filter(row=>{const job=jobs.get(row.jobId),hay=[row.vendor,row.category,row.notes,row.receiptUrl,row.jobLabel,job?expenseJobLabel(job):''].join(' ').toLowerCase();return !query||hay.includes(query)}).slice().sort((a,b)=>String(b.expenseDate||'').localeCompare(String(a.expenseDate||''))||String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
 root.innerHTML='<div class="expense-summary-grid"><div class="expense-total"><span>This month</span><strong>'+expenseMoney(monthTotal)+'</strong></div><div class="expense-total"><span>This year</span><strong>'+expenseMoney(yearTotal)+'</strong></div><div class="expense-total"><span>All recorded expenses</span><strong>'+expenseMoney(sum(rows))+'</strong></div></div><div class="expense-toolbar"><strong>'+filtered.length+' expense'+(filtered.length===1?'':'s')+'</strong><div><button type="button" class="btn" id="expenseRefresh">Refresh</button></div></div>'+(expenseBusy?'<div class="completed-empty">Saving expense…</div>':'')+(filtered.length?'<div class="expense-table-wrap"><table class="completed-table expense-table"><thead><tr><th>Date</th><th>Vendor</th><th>Category</th><th>Customer / job</th><th>Amount</th><th>Receipt</th><th></th></tr></thead><tbody>'+filtered.map(row=>{const job=jobs.get(row.jobId);return '<tr><td>'+esc(row.expenseDate?fmtDate(row.expenseDate):'—')+'</td><td><strong>'+esc(row.vendor||'—')+'</strong>'+(row.notes?'<div class="expense-note">'+esc(row.notes)+'</div>':'')+'</td><td>'+esc(row.category||'Other')+'</td><td>'+esc(job?expenseJobLabel(job):row.jobLabel||'—')+'</td><td>'+expenseMoney(row.amount)+'</td><td>'+(row.receiptUrl?'<a class="expense-receipt" href="'+esc(row.receiptUrl)+'" target="_blank" rel="noopener noreferrer">View</a>':'—')+'</td><td><div class="expense-actions"><button class="btn" type="button" data-expense-edit="'+esc(row.id)+'">Edit</button><button class="btn expense-delete" type="button" data-expense-delete="'+esc(row.id)+'">Delete</button></div></td></tr>'}).join('')+'</tbody></table></div>':'<div class="completed-empty">No expenses yet. Add one to start tracking shop costs.</div>');
 $('expenseRefresh').onclick=()=>refreshCloudJobs();
 root.querySelectorAll('[data-expense-edit]').forEach(button=>button.onclick=()=>openExpenseForm(rows.find(row=>row.id===button.dataset.expenseEdit)));
 root.querySelectorAll('[data-expense-delete]').forEach(button=>button.onclick=()=>deleteExpense(button.dataset.expenseDelete));
}
function openExpenseForm(expense,jobId){
 const current=expense||{},selectedJobId=jobId||current.jobId||'',categories=[...new Set(expenseCategories.concat(current.category?[current.category]:[]))],jobs=expenseJobs(),jobOptions=jobs.map(job=>'<option value="'+esc(job.id)+'" '+(selectedJobId===job.id?'selected':'')+'>'+esc(expenseJobLabel(job))+'</option>').join('');
 $('modalRoot').innerHTML='<div class="modal-backdrop" id="expenseBackdrop"><div class="modal expense-modal" role="dialog" aria-modal="true" aria-labelledby="expenseFormTitle"><form id="expenseForm"><div class="modalhead"><div><h2 id="expenseFormTitle">'+(expense?'Edit expense':'Add expense')+'</h2><div class="hint">Saved to the shared shop expense list</div></div><button type="button" class="close" id="expenseClose" aria-label="Close">×</button></div><div class="expense-form-grid"><label>Date<input name="expenseDate" type="date" required value="'+esc(current.expenseDate||dateISO(new Date()))+'"></label><label>Vendor<input name="vendor" required maxlength="120" placeholder="Store or supplier" value="'+esc(current.vendor||'')+'"></label><label>Category<select name="category">'+categories.map(value=>'<option '+(current.category===value?'selected':'')+'>'+esc(value)+'</option>').join('')+'</select></label><label>Amount<input name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" required placeholder="0.00" value="'+(current.amount==null?'':esc(current.amount))+'"></label><label class="expense-job-field">Customer / job (optional)<select name="jobId"><option value="">General shop expense</option>'+jobOptions+'</select></label><label class="expense-receipt-field">Receipt link (optional)<input name="receiptUrl" type="url" placeholder="Paste a link to the receipt" value="'+esc(current.receiptUrl||'')+'"></label><label class="expense-notes-field">Notes<textarea name="notes" rows="3" maxlength="1000" placeholder="What was purchased or why">'+esc(current.notes||'')+'</textarea></label></div><div class="modalfoot"><button type="button" class="btn" id="expenseCancel">Cancel</button><div class="footright"><button type="submit" class="btn primary" id="expenseSave">'+(expense?'Save changes':'Save expense')+'</button></div></div></form></div></div>';
 const close=()=>closeModal();$('expenseClose').onclick=close;$('expenseCancel').onclick=close;$('expenseBackdrop').onclick=event=>{if(event.target.id==='expenseBackdrop')close()};
 $('expenseForm').onsubmit=event=>saveExpense(event,expense);
 $('expenseForm').elements.vendor.focus();
}
async function persistSharedExpenses(expenses){
 if(!remoteReady||!profile||!authSession)throw new Error('Sign in to save expenses to the shared shop.');
 const board=boardRecord('Shop Work')||remoteBoardRows[0],stage=remoteStageRows.find(row=>row.board_id===board?.id&&/need to do/i.test(row.name))||remoteStageRows.find(row=>row.board_id===board?.id);
 if(!board||!stage)throw new Error('Shop Work needs a board and workflow stage before expenses can be saved.');
 const id=screenInventoryRecordId||screenInventoryJobId(profile.organization_id);
 const {data:existing,error:readError}=await supabaseClient.from('jobs').select('custom_fields').eq('id',id).eq('organization_id',profile.organization_id).maybeSingle();if(readError)throw readError;
 const fields={...(existing?.custom_fields||{}),appRecord:'screen_inventory_v1',screenInventory:existing?.custom_fields?.screenInventory||data.screenInventory||{},manufacturerOptions:existing?.custom_fields?.manufacturerOptions||data.manufacturerOptions||{apparel:[],cap:[]},customers:existing?.custom_fields?.customers||data.customers||[],expenses};
 const payload={id,organization_id:profile.organization_id,board_id:board.id,stage_id:stage.id,sort_order:999999,title:'Shop screen inventory',customer:'',quantity:'0',garment:'',due_date:null,scheduled_date:null,production_area:'Shop Work',estimated_hours:1,ink_type:'',cap_decoration:'',leather_patch_color:'',thread_color:'',artwork_required:false,screen_setup:{front:[],back:[],combine:false},notes:'',invoice_status:'Not invoiced',custom_fields:fields,source_job_id:null,child_type:null,is_linked:false,mockup_path:null,created_by:authSession.user.id,updated_by:authSession.user.id};
 const {error}=await supabaseClient.from('jobs').upsert([payload],{onConflict:'id'});if(error)throw error;screenInventoryRecordId=id;
}
async function saveExpense(event,existing){
 event.preventDefault();if(expenseBusy)return;
 const form=event.currentTarget,button=$('expenseSave'),values=new FormData(form),amount=Number(values.get('amount')),vendor=String(values.get('vendor')||'').trim();
 if(!vendor||!Number.isFinite(amount)||amount<=0){toast('Enter a vendor and a valid amount.');return}
 const jobId=String(values.get('jobId')||'')||null,job=jobId?expenseJobs().find(item=>item.id===jobId):null;
 const row={...(existing||{}),id:existing?.id||crypto.randomUUID(),expenseDate:String(values.get('expenseDate')||dateISO(new Date())),vendor,category:String(values.get('category')||'Other'),amount,jobId,jobLabel:job?expenseJobLabel(job):'',receiptUrl:String(values.get('receiptUrl')||'').trim(),notes:String(values.get('notes')||'').trim(),createdAt:existing?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString(),createdBy:existing?.createdBy||authSession.user.id,updatedBy:authSession.user.id};
 const previous=Array.isArray(data.expenses)?data.expenses.slice():[],next=existing?previous.map(item=>item.id===row.id?row:item):[row,...previous];
 expenseBusy=true;window.addisonExpenseSaveInProgress=true;button.disabled=true;button.textContent='Saving…';
 try{await persistSharedExpenses(next);data.expenses=next;closeModal();render();toast(existing?'Expense updated':'Expense saved to the shared shop')}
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
