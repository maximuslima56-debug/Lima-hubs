const $=s=>document.querySelector(s);
const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const today=()=>new Date().toISOString().slice(0,10);
const esc=s=>String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

const SUPABASE_URL='https://kiwerhmorqisetbjthqx.supabase.co';
const SUPABASE_KEY='sb_publishable_zJ5WjlD_V1Zfyj795CcS-g_H896CqLL';
const OWNER_UID='cecbc4bd-4457-4d9d-8526-3e09305fdeec';
const sb=window.supabase?.createClient(SUPABASE_URL,SUPABASE_KEY)||null;

const seed={
  company:{id:null,slug:'studio-bella',name:'Studio Bella',segment:'Barbearia',phone:'(92) 99999-0000',address:'Manaus - AM',description:'Beleza, cuidado e atendimento personalizado.'},
  bookings:[
    {id:1,client:'Mariana Costa',service:'Corte + escova',professional:'Ana Paula',date:today(),time:'09:00',price:120,status:'Confirmado'},
    {id:2,client:'Lucas Mendes',service:'Corte masculino',professional:'Rafael Lima',date:today(),time:'10:30',price:65,status:'Confirmado'},
    {id:3,client:'Beatriz Souza',service:'Design de sobrancelhas',professional:'Camila Rocha',date:today(),time:'13:00',price:55,status:'Pendente'}
  ],
  services:[
    {id:1,name:'Corte degradê',category:'Barbearia',price:55,duration:45,description:'Degradê na navalha com acabamento.',photo:''},
    {id:2,name:'Corte + escova',category:'Cabelo',price:120,duration:60,description:'Corte personalizado e finalização.',photo:''},
    {id:3,name:'Design de sobrancelhas',category:'Sobrancelhas',price:55,duration:40,description:'Design com acabamento personalizado.',photo:''},
    {id:4,name:'Extensão de cílios',category:'Cílios',price:180,duration:120,description:'Realce do olhar com aplicação profissional.',photo:''}
  ],
  team:[
    {id:1,name:'Ana Paula',role:'Cabeleireira',commission:40,photo:''},
    {id:2,name:'Rafael Lima',role:'Barbeiro',commission:45,photo:''},
    {id:3,name:'Camila Rocha',role:'Designer',commission:40,photo:''}
  ],
  products:[
    {id:1,name:'Óleo finalizador',stock:12,price:39.9,photo:''},
    {id:2,name:'Shampoo profissional',stock:8,price:59.9,photo:''}
  ],
  clients:[{id:1,name:'Mariana Costa',phone:'(92) 99999-1111',visits:5},{id:2,name:'Lucas Mendes',phone:'(92) 98888-2222',visits:3}],
  transactions:[
    {id:1,type:'Receita',description:'Atendimento — Ana Paula',professional:'Ana Paula',amount:120,date:today()},
    {id:2,type:'Receita',description:'Atendimento — Rafael Lima',professional:'Rafael Lima',amount:65,date:today()},
    {id:3,type:'Despesa',description:'Materiais',professional:'Empresa',amount:180,date:today()}
  ],
  subscriptions:[
    {company:'Studio Bella',plan:'Profissional',amount:99,status:'Ativa'},
    {company:'Barbearia Style',plan:'Essencial',amount:59,status:'Ativa'},
    {company:'Lash House',plan:'Completo',amount:149,status:'Ativa'}
  ],
  currentUser:null,sessionUser:null,bookingsCounter:4
};

let db;try{db=JSON.parse(localStorage.getItem('limahub_v4_db'))||structuredClone(seed)}catch(e){db=structuredClone(seed)}
const defaultHours={1:{open:true,start:'09:00',end:'18:00'},2:{open:true,start:'09:00',end:'18:00'},3:{open:true,start:'09:00',end:'18:00'},4:{open:true,start:'09:00',end:'18:00'},5:{open:true,start:'09:00',end:'18:00'},6:{open:true,start:'09:00',end:'16:00'},0:{open:false,start:'09:00',end:'13:00'}};
db.businessHours=db.businessHours||structuredClone(defaultHours);
db.closedDates=db.closedDates||[];
db.timeBlocks=db.timeBlocks||[];
db.company=db.company||structuredClone(seed.company);
function save(){localStorage.setItem('limahub_v4_db',JSON.stringify(db))}

let page='home',clientTab='servicos',toastTimer,devClicks=0,devClickTimer;
const roles={
  owner:{name:'Desenvolvedor / Administrador geral',person:'Conta única do proprietário',icon:'🛠️'},
  entrepreneur:{name:'Empreendedor',person:'Responsável da empresa',icon:'🏢'},
  employee:{name:'Profissional / Sócio',person:'Acesso individual',icon:'✂️'},
  customer:{name:'Cliente final',person:'Área do consumidor',icon:'🛍️'}
};

function notify(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2800)}
function avatarEl(name,photo,cls='avatar'){
  if(photo)return `<img class="${cls} photo-avatar" src="${esc(photo)}" alt="${esc(name)}">`;
  return `<span class="${cls}">${esc((name||'?')[0].toUpperCase())}</span>`;
}
function previewFile(input,previewId){
  const file=input?.files?.[0],prev=$('#'+previewId);
  if(!file||!prev)return;
  if(!file.type.startsWith('image/')){notify('Selecione um arquivo de imagem.');return}
  const url=URL.createObjectURL(file);
  prev.src=url;prev.style.display='block';
}
async function uploadPhoto(bucket,file,folder){
  if(!file)return '';
  if(!file.type.startsWith('image/')){notify('Arquivo inválido.');return ''}
  if(file.size>5*1024*1024){notify('Imagem acima de 5 MB.');return ''}
  if(sb&&db.sessionUser){
    const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';
    const path=`${folder}/${db.sessionUser.id}/${Date.now()}-${Math.random().toString(36).slice(2,7)}.${ext}`;
    const {error}=await sb.storage.from(bucket).upload(path,file,{upsert:false});
    if(!error){
      const {data}=sb.storage.from(bucket).getPublicUrl(path);
      if(data?.publicUrl)return data.publicUrl;
    }
  }
  return await new Promise(res=>{const r=new FileReader();r.onload=()=>res(String(r.result||''));r.readAsDataURL(file)});
}

function triggerHiddenDev(){
  devClicks++;clearTimeout(devClickTimer);
  devClickTimer=setTimeout(()=>{devClicks=0},1400);
  if(devClicks>=5){devClicks=0;openOwnerLoginModal()}
}
function openOwnerLoginModal(){
  modal('Acesso restrito do desenvolvedor',`<div class="notice">Apenas a conta única do proprietário (${OWNER_UID}) acessa o painel geral.</div><div class="form-grid"><div class="field full"><label>E-mail</label><input id="owneremail" type="email" autocomplete="username"></div><div class="field full"><label>Senha</label><input id="ownerpass" type="password" autocomplete="current-password"></div></div>`,'loginOwnerSupabase()');
}
async function loginOwnerSupabase(){
  const email=($('#owneremail').value||'').trim();
  const password=$('#ownerpass').value||'';
  if(!sb){notify('Supabase indisponível.');return}
  if(!email||!password){notify('Informe e-mail e senha.');return}
  const {data,error}=await sb.auth.signInWithPassword({email,password});
  if(error){notify(error.message||'Credenciais inválidas.');return}
  if(data.user.id!==OWNER_UID){
    await sb.auth.signOut();
    notify('Acesso negado: esta conta não é o proprietário único.');
    return;
  }
  const {data:prof}=await sb.from('profiles').select('role').eq('id',data.user.id).maybeSingle();
  if(prof?.role!=='owner'){
    await sb.auth.signOut();
    notify('Perfil owner não confirmado no banco.');
    return;
  }
  db.sessionUser={id:data.user.id,email:data.user.email};
  db.currentUser='owner';page='home';save();closeModal();await syncFromSupabase();render();notify('Acesso do desenvolvedor autenticado.');
}

async function syncFromSupabase(){
  if(!sb)return;
  try{
    const [svc,tm,prd,cmp]=await Promise.all([
      sb.from('services').select('id,name,category,description,duration_min,price,photo_url').order('created_at',{ascending:false}),
      sb.from('team_members').select('id,name,role_title,commission_pct,photo_url').order('created_at',{ascending:false}),
      sb.from('products').select('id,name,stock,price,photo_url').order('created_at',{ascending:false}),
      sb.from('companies').select('id,slug,name,segment,phone,address,description').limit(1).maybeSingle()
    ]);
    if(cmp.data)db.company={...db.company,...cmp.data};
    if(svc.data?.length)db.services=svc.data.map(x=>({id:x.id,name:x.name,category:x.category||'Geral',description:x.description||'',duration:x.duration_min||45,price:Number(x.price||0),photo:x.photo_url||''}));
    if(tm.data?.length)db.team=tm.data.map(x=>({id:x.id,name:x.name,role:x.role_title||'Profissional',commission:Number(x.commission_pct||0),photo:x.photo_url||''}));
    if(prd.data?.length)db.products=prd.data.map(x=>({id:x.id,name:x.name,stock:Number(x.stock||0),price:Number(x.price||0),photo:x.photo_url||''}));
    save();
  }catch(_){}
}

function loginScreen(){
  $('#app').innerHTML=`<div class="login-screen"><section class="login-visual"><div class="brand"><div class="brand-mark">L</div>LIMA <span>HUB</span></div><div><div class="eyebrow">Uma plataforma. Vários negócios.</div><h1>Seu negócio em outro <span>nível.</span></h1><p>Entre nos ambientes principais do LIMA HUB e teste a gestão empresarial e a experiência do cliente.</p></div><div class="mini hidden-dev-trigger" onclick="triggerHiddenDev()">LIMA HUB • AMBIENTE DE TESTES • VERSÃO 3</div></section><section class="login-panel"><div class="login-inner"><div class="eyebrow">Acessos</div><h2>Bem-vindo ao LIMA HUB</h2><p>Escolha o ambiente para entrar. O acesso do desenvolvedor é protegido e oculto.</p><div class="access-list"><button class="access-option" onclick="enter('entrepreneur')"><span class="big-icon">🏢</span><span><b>Painel empreendedor</b><small>Serviços com foto, agenda, equipe, estoque e financeiro</small></span></button><button class="access-option" onclick="enter('customer')"><span class="big-icon">🛍️</span><span><b>Área do cliente</b><small>Vitrine pública, agendamento e loja de produtos</small></span></button></div><div class="login-foot">Sessão conectada ao Supabase quando autenticada; alterações locais ficam salvas neste navegador.</div></div></section></div>`;
}
function enter(role){db.currentUser=role;save();page=role==='customer'?'client':'home';render()}
async function logout(){
  if(sb)try{await sb.auth.signOut()}catch(_){}
  db.sessionUser=null;db.currentUser=null;save();
  if(window.location.search.includes('empresa='))history.replaceState({},'',window.location.pathname);
  loginScreen();
}
function navItems(){
  if(db.currentUser==='owner')return [['home','▦','Visão geral'],['companies','▣','Empresas'],['subscriptions','◇','Planos e assinaturas'],['ownerfinance','＄','Financeiro LIMA HUB'],['users','♙','Usuários e acessos'],['modules','✣','Módulos'],['reports','▤','Relatórios'],['settings','⚙','Configurações']];
  if(db.currentUser==='employee')return [['home','▦','Meu painel'],['mybookings','▣','Meus atendimentos'],['myfinance','＄','Meu faturamento'],['profile','♙','Meu perfil']];
  return [['home','▦','Visão geral'],['business','⌂','Meu negócio'],['services','✂','Serviços'],['bookings','▣','Agendamentos'],['team','♙','Equipe e sócios'],['clients','♡','Clientes / CRM'],['products','▤','Produtos e estoque'],['finance','＄','Financeiro'],['marketing','✧','Marketing'],['reports','▥','Relatórios'],['settings','⚙','Configurações']];
}
function shell(content){
  const role=roles[db.currentUser];
  $('#app').innerHTML=`<div class="app-shell"><header class="topbar"><div class="brand"><div class="brand-mark">L</div>LIMA <span>HUB</span></div><div class="top-actions"><span class="role-chip">${role.icon} ${role.name}</span><span class="user-chip"><b>${esc(db.sessionUser?.email||role.person)}</b></span><button class="btn ghost" onclick="logout()">Sair</button></div></header><div class="layout"><aside class="sidebar"><div class="side-label">Menu principal</div>${navItems().map(([id,ic,n])=>`<button class="nav-item ${page===id?'active':''}" onclick="go('${id}')"><span class="nav-icon">${ic}</span>${n}</button>`).join('')}<div class="side-bottom"><div class="eyebrow">LIMA HUB</div><small>Conectado ao projeto Supabase configurado.</small></div></aside><main class="main">${content}</main></div></div>`;
}
function head(title,desc,actions=''){return `<div class="page-head"><div><div class="eyebrow">LIMA HUB / ${roles[db.currentUser].name}</div><h1>${title}</h1><p>${desc}</p></div><div class="head-actions">${actions}</div></div>`}
function stat(label,value,icon,sub='Indicador do sistema'){return `<div class="card"><div class="stat-top">${label}<span class="stat-icon">${icon}</span></div><div class="stat-value">${value}</div><div class="positive">${sub}</div></div>`}
function table(headers,rows){return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.join(''):`<tr><td colspan="${headers.length}" class="empty">Nenhum registro encontrado.</td></tr>`}</tbody></table></div>`}

function ownerHome(){
  const mrr=db.subscriptions.filter(s=>s.status==='Ativa').reduce((a,s)=>a+s.amount,0);
  return `${head('Painel do proprietário','Acompanhe o crescimento e a operação de toda a plataforma.')}<div class="grid stats">${stat('Receita mensal recorrente',money(mrr),'＄')}${stat('Empresas cadastradas',String(db.subscriptions.length).padStart(2,'0'),'▣')}${stat('Serviços cadastrados',String(db.services.length).padStart(2,'0'),'✂')}${stat('Assinaturas ativas',String(db.subscriptions.filter(s=>s.status==='Ativa').length).padStart(2,'0'),'◇')}</div><div class="grid two-col"><section class="card"><div class="section-title"><h2>Receita por plano</h2><span>MRR</span></div><div class="bar-list"><div class="bar-row"><span>Essencial</span><div class="bar-track"><div class="bar-fill" style="width:40%"></div></div><b>${money(59)}</b></div><div class="bar-row"><span>Profissional</span><div class="bar-track"><div class="bar-fill" style="width:66%"></div></div><b>${money(99)}</b></div><div class="bar-row"><span>Completo</span><div class="bar-track"><div class="bar-fill" style="width:100%"></div></div><b>${money(149)}</b></div></div></section><section class="card"><div class="section-title"><h2>Saúde da plataforma</h2><span>Visão geral</span></div><div class="bar-list"><div class="split"><span class="muted">Conta owner</span><b>Ativa</b></div><div class="split"><span class="muted">Storage buckets</span><b>3 públicos</b></div><div class="split"><span class="muted">Pagamentos pendentes</span><b>0</b></div><div class="split"><span class="muted">Uso do sistema</span><b>Estável</b></div></div></section></div><section class="card" style="margin-top:16px"><div class="section-title"><h2>Empresas na plataforma</h2><button class="btn" onclick="go('companies')">Gerenciar empresas</button></div>${companyTable()}</section>`;
}
function companyTable(){return table(['Empresa','Plano','Mensalidade','Status'],db.subscriptions.map(s=>`<tr><td><b>${esc(s.company)}</b></td><td>${esc(s.plan)}</td><td>${money(s.amount)}</td><td><span class="status">${esc(s.status)}</span></td></tr>`))}
function ownerPage(){
  if(page==='home')return ownerHome();
  if(page==='companies')return `${head('Empresas','Gerencie os negócios que utilizam o LIMA HUB.')}<section class="card">${companyTable()}</section>`;
  if(page==='subscriptions'){
    const plans=[
      ['Essencial','R$ 59','Entrada: agenda base, catálogo inicial e operação simples com baixo custo de adoção.'],
      ['Profissional (Pro)','R$ 99','Segundo plano mais caro: libera equipe com comissões, bloqueios de agenda, CRM e compartilhamento para gerar mais receita.'],
      ['Completo','R$ 149','Plano topo: reúne todas as funcionalidades disponíveis, relatórios avançados, mídia no Storage, automações e suporte prioritário.']
    ];
    return `${head('Planos e assinaturas','Justificativa de cada mensalidade e receita recorrente.')}<div class="grid three-col">${plans.map(x=>`<div class="card"><div class="eyebrow">Plano LIMA HUB</div><h2>${x[0]}</h2><div class="stat-value">${x[1]}<small class="mini"> / mês</small></div><p class="muted">${x[2]}</p></div>`).join('')}</div><section class="card" style="margin-top:16px">${companyTable()}</section>`;
  }
  if(page==='ownerfinance'){const total=db.subscriptions.reduce((a,s)=>a+s.amount,0);return `${head('Financeiro do LIMA HUB','Receitas da plataforma, separadas do faturamento das empresas.')}<div class="grid stats">${stat('MRR contratado',money(total),'＄')}${stat('Receita anual projetada',money(total*12),'↗')}${stat('Empresas pagantes',db.subscriptions.length,'▣')}${stat('Inadimplência',money(0),'✓')}</div><section class="card">${companyTable()}</section>`}
  if(page==='users')return `${head('Usuários e acessos','Papéis e permissões da plataforma.')}<section class="card">${table(['Perfil','Acesso','Regra'],[['Administrador geral','Toda a plataforma','Conta única protegida (UID fixo)'],['Empreendedor','Sua empresa','Isolamento por empresa via RLS'],['Profissional / sócio','Dados autorizados','Visão individual por padrão'],['Cliente','Sua conta e pedidos','Somente seus dados']].map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`))}</section>`;
  if(page==='modules')return `${head('Módulos','Organize os recursos disponíveis por segmento.')}<div class="grid three-col">${['Agendamentos','CRM','Financeiro','Estoque','Equipe','Loja online','Marketing','Relatórios','Notificações'].map(x=>`<div class="card"><div class="split"><b>${x}</b><span class="status">Ativo</span></div><p class="mini">Módulo configurado por plano.</p></div>`).join('')}</div>`;
  return `${head(page==='reports'?'Relatórios gerais':'Configurações da plataforma','Área administrativa do proprietário.')}<section class="card"><div class="empty">Configurações gerais e relatórios consolidados do LIMA HUB.</div></section>`;
}

function entrepreneurHome(){
  const rev=db.transactions.filter(t=>t.type==='Receita').reduce((a,t)=>a+t.amount,0),todayBookings=db.bookings.filter(b=>b.date===today()).length;
  return `${head('Visão geral','Bem-vindo ao painel da sua empresa.','<button class="btn primary" onclick="shareMyPage()">↗ Compartilhar minha página</button>')}<div class="hero"><div><div class="eyebrow">Seu negócio em movimento</div><h2>${esc(db.company.name)}</h2><p>Gerencie serviços, fotos, equipe, agendamentos e resultados do seu negócio.</p></div><div class="hero-bubble"><strong>${money(rev)}</strong><small>Receitas lançadas</small></div></div><div class="grid stats">${stat('Receitas registradas',money(rev),'＄')}${stat('Agendamentos de hoje',todayBookings,'▣')}${stat('Clientes cadastrados',db.clients.length,'♡')}${stat('Profissionais',db.team.length,'♙')}</div><div class="grid two-col"><section class="card"><div class="section-title"><h2>Próximos agendamentos</h2><button class="btn" onclick="go('bookings')">Ver agenda</button></div>${table(['Horário','Cliente','Serviço','Profissional'],db.bookings.slice(0,5).map(b=>`<tr><td>${b.time}</td><td>${esc(b.client)}</td><td>${esc(b.service)}</td><td>${esc(b.professional)}</td></tr>`))}</section><section class="card"><div class="section-title"><h2>Faturamento por profissional</h2><span>Registros</span></div>${teamBars()}</section></div>`;
}
function teamBars(){const vals=db.team.map(p=>({name:p.name,total:db.transactions.filter(t=>t.type==='Receita'&&t.professional===p.name).reduce((a,t)=>a+t.amount,0)}));const max=Math.max(1,...vals.map(x=>x.total));return `<div class="bar-list">${vals.map(v=>`<div class="bar-row"><span>${esc(v.name.split(' ')[0])}</span><div class="bar-track"><div class="bar-fill" style="width:${v.total/max*100}%"></div></div><b>${money(v.total)}</b></div>`).join('')}</div>`}

function entrepreneurPage(){
  if(page==='home')return entrepreneurHome();
  if(page==='business')return `${head('Meu negócio','Informações e apresentação pública da empresa.')}<section class="card"><div class="form-grid"><div class="field"><label>Nome da empresa</label><input id="cmpname" value="${esc(db.company.name)}"></div><div class="field"><label>Segmento</label><select id="cmpseg">${['Barbearia','Salão de beleza','Estética','Loja'].map(o=>`<option ${db.company.segment===o?'selected':''}>${o}</option>`).join('')}</select></div><div class="field"><label>Telefone</label><input id="cmpphone" value="${esc(db.company.phone)}"></div><div class="field"><label>Endereço</label><input id="cmpaddr" value="${esc(db.company.address)}"></div><div class="field full"><label>Descrição</label><textarea id="cmpdesc" rows="3">${esc(db.company.description)}</textarea></div></div><button class="btn primary" style="margin-top:15px" onclick="saveCompany()">Salvar informações</button></section>`;
  if(page==='services')return `${head('Serviços','Catálogo de cortes e procedimentos com foto, preço e duração.','<button class="btn primary" onclick="openService()">+ Novo serviço</button>')}<section class="card">${table(['Serviço','Categoria','Duração','Preço'],db.services.map(s=>`<tr><td><span class="person">${s.photo?`<img class="thumb-img" src="${esc(s.photo)}" alt="${esc(s.name)}">`:''}<b>${esc(s.name)}</b></span></td><td>${esc(s.category)}</td><td>${s.duration} min</td><td>${money(s.price)}</td></tr>`))}</section>`;
  if(page==='bookings')return `${head('Agendamentos','Acompanhe e organize os horários da equipe.','<button class="btn primary" onclick="openBooking()">+ Novo agendamento</button>')}<section class="card">${table(['Data','Horário','Cliente','Serviço','Profissional','Status'],db.bookings.map(b=>`<tr><td>${b.date}</td><td>${b.time}</td><td>${esc(b.client)}</td><td>${esc(b.service)}</td><td>${esc(b.professional)}</td><td><span class="status ${b.status==='Pendente'?'pending':''}">${b.status}</span></td></tr>`))}</section>`;
  if(page==='team')return `${head('Equipe e sócios','Cadastre profissionais, foto e comissão individual.','<button class="btn primary" onclick="openTeam()">+ Adicionar profissional</button>')}<section class="card">${table(['Profissional','Função','Comissão','Faturamento registrado'],db.team.map(p=>`<tr><td><span class="person">${avatarEl(p.name,p.photo)}<b>${esc(p.name)}</b></span></td><td>${esc(p.role)}</td><td>${p.commission}%</td><td>${money(db.transactions.filter(t=>t.type==='Receita'&&t.professional===p.name).reduce((a,t)=>a+t.amount,0))}</td></tr>`))}</section>`;
  if(page==='clients')return `${head('Clientes / CRM','Relacionamento, histórico e dados de atendimento.','<button class="btn primary" onclick="openClient()">+ Novo cliente</button>')}<section class="card">${table(['Cliente','Telefone','Visitas'],db.clients.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.phone)}</td><td>${c.visits}</td></tr>`))}</section>`;
  if(page==='products')return `${head('Produtos e estoque','Acompanhe produtos, foto e quantidade disponível.','<button class="btn primary" onclick="openProduct()">+ Novo produto</button>')}<section class="card">${table(['Produto','Estoque','Preço'],db.products.map(p=>`<tr><td><span class="person">${p.photo?`<img class="thumb-img" src="${esc(p.photo)}" alt="${esc(p.name)}">`:''}<b>${esc(p.name)}</b></span></td><td>${p.stock} un.</td><td>${money(p.price)}</td></tr>`))}</section>`;
  if(page==='finance')return financePage();
  if(page==='reports')return `${head('Relatórios','Indicadores da empresa e da equipe.')}<div class="grid stats">${stat('Receita total',money(db.transactions.filter(t=>t.type==='Receita').reduce((a,t)=>a+t.amount,0)),'＄')}${stat('Despesas',money(db.transactions.filter(t=>t.type==='Despesa').reduce((a,t)=>a+t.amount,0)),'↘')}${stat('Resultado',money(db.transactions.reduce((a,t)=>a+(t.type==='Receita'?t.amount:-t.amount),0)),'▥')}${stat('Clientes',db.clients.length,'♡')}</div><section class="card">${teamBars()}</section>`;
  if(page==='settings')return scheduleSettingsPage();
  return `${head('Marketing','Divulgação e relacionamento com clientes.')}<section class="card"><div class="empty">Campanhas e links prontos para operação.</div></section>`;
}
function saveCompany(){
  db.company={...db.company,name:$('#cmpname').value.trim()||'Studio Bella',segment:$('#cmpseg').value,phone:$('#cmpphone').value.trim(),address:$('#cmpaddr').value.trim(),description:$('#cmpdesc').value.trim()};
  save();render();notify('Informações da empresa salvas.');
}

const weekdayNames=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
function scheduleSettingsPage(){return `${head('Funcionamento e bloqueios','Defina dias, horários, feriados e períodos sem atendimento.','<button class="btn primary" onclick="openHoursEditor()">Editar funcionamento semanal</button>')}<section class="card"><div class="section-title"><h2>Horário semanal</h2></div>${table(['Dia','Situação','Abre','Fecha'],weekdayNames.map((n,i)=>{const h=db.businessHours[i]||defaultHours[i];return `<tr><td>${n}</td><td>${h.open?'<span class="status">Aberto</span>':'<span class="status pending">Fechado</span>'}</td><td>${h.open?h.start:'—'}</td><td>${h.open?h.end:'—'}</td></tr>`}))}</section><section class="card" style="margin-top:16px"><h2>Fechar um dia inteiro</h2><div class="form-grid"><div class="field"><label>Data</label><input type="date" id="closedate" min="${today()}"></div><div class="field"><label>Motivo (opcional)</label><input id="closereason" placeholder="Feriado, folga..."></div></div><button class="btn primary" style="margin-top:12px" onclick="addClosedDate()">Bloquear esse dia</button>${db.closedDates.length?table(['Data','Motivo','Ação'],db.closedDates.map((x,i)=>`<tr><td>${x.date}</td><td>${esc(x.reason||'Fechado')}</td><td><button class="btn danger" onclick="removeClosedDate(${i})">Remover</button></td></tr>`)):'<p class="mini">Nenhum dia extra bloqueado.</p>'}</section><section class="card" style="margin-top:16px"><h2>Bloquear um período</h2><div class="form-grid"><div class="field"><label>Data</label><input type="date" id="blockdate" min="${today()}"></div><div class="field"><label>De</label><input type="time" id="blockstart" value="12:00"></div><div class="field"><label>Até</label><input type="time" id="blockend" value="13:00"></div><div class="field"><label>Profissional</label><select id="blockpro"><option value="Todos">Toda a empresa</option>${db.team.map(p=>`<option>${esc(p.name)}</option>`).join('')}</select></div><div class="field full"><label>Motivo (opcional)</label><input id="blockreason" placeholder="Intervalo, reunião..."></div></div><button class="btn primary" style="margin-top:12px" onclick="addTimeBlock()">Bloquear período</button>${db.timeBlocks.length?table(['Data','Período','Profissional','Motivo','Ação'],db.timeBlocks.map((x,i)=>`<tr><td>${x.date}</td><td>${x.start}–${x.end}</td><td>${esc(x.professional)}</td><td>${esc(x.reason||'—')}</td><td><button class="btn danger" onclick="removeTimeBlock(${i})">Remover</button></td></tr>`)):'<p class="mini">Nenhum período bloqueado.</p>'}</section>`}
function openHoursEditor(){modal('Funcionamento semanal',`<p class="mini">Desative os dias em que a empresa não atende e ajuste os horários.</p>${weekdayNames.map((n,i)=>{const h=db.businessHours[i]||defaultHours[i];return `<div class="form-grid" style="align-items:end;border-bottom:1px solid var(--line);padding:9px 0"><div class="field"><label><input type="checkbox" id="dayopen${i}" ${h.open?'checked':''}> ${n}</label></div><div class="field"><label>Abre</label><input type="time" id="daystart${i}" value="${h.start}"></div><div class="field"><label>Fecha</label><input type="time" id="dayend${i}" value="${h.end}"></div></div>`}).join('')}`,'saveBusinessHours()')}
function saveBusinessHours(){for(let i=0;i<7;i++){const open=$('#dayopen'+i).checked,start=$('#daystart'+i).value,end=$('#dayend'+i).value;if(open&&(!start||!end||start>=end)){notify('Confira os horários de abertura e fechamento.');return}db.businessHours[i]={open,start,end}}save();closeModal();render();notify('Funcionamento atualizado.')}
function addClosedDate(){const date=$('#closedate').value;if(!date){notify('Escolha uma data.');return}if(db.closedDates.some(x=>x.date===date)){notify('Essa data já está bloqueada.');return}db.closedDates.push({date,reason:$('#closereason').value.trim()});save();render();notify('Dia bloqueado para agendamentos.')}
function removeClosedDate(i){db.closedDates.splice(i,1);save();render()}
function addTimeBlock(){const date=$('#blockdate').value,start=$('#blockstart').value,end=$('#blockend').value,professional=$('#blockpro').value;if(!date||!start||!end||start>=end){notify('Informe data e período válidos.');return}db.timeBlocks.push({date,start,end,professional,reason:$('#blockreason').value.trim()});save();render();notify('Período bloqueado.')}
function removeTimeBlock(i){db.timeBlocks.splice(i,1);save();render()}
function dateWeekday(date){const [y,m,d]=date.split('-').map(Number);return new Date(y,m-1,d).getDay()}
function availabilityReason(date,time,professional){if(!date)return 'Escolha uma data.';if(db.closedDates.some(x=>x.date===date))return 'A empresa estará fechada nesta data.';const h=db.businessHours[dateWeekday(date)]||defaultHours[dateWeekday(date)];if(!h.open)return 'A empresa não atende neste dia da semana.';if(time<h.start||time>=h.end)return `Atendimento disponível das ${h.start} às ${h.end}.`;if(db.timeBlocks.some(x=>x.date===date&&(x.professional==='Todos'||x.professional===professional)&&time>=x.start&&time<x.end))return 'Esse período está bloqueado.';return ''}
function availableTimes(date,professional){if(!date)return [];const h=db.businessHours[dateWeekday(date)]||defaultHours[dateWeekday(date)];if(!h.open||db.closedDates.some(x=>x.date===date))return [];const out=[];let [hh,mm]=h.start.split(':').map(Number),[eh,em]=h.end.split(':').map(Number);for(let t=hh*60+mm;t<eh*60+em;t+=30){const time=String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');if(!availabilityReason(date,time,professional)&&!db.bookings.some(b=>b.date===date&&b.time===time&&b.professional===professional))out.push(time)}return out}
function refreshClientTimes(){const times=availableTimes($('#guestdate').value,$('#guestpro').value),sel=$('#guesttime');sel.innerHTML=times.length?times.map(t=>`<option>${t}</option>`).join(''):'<option value="">Sem horários disponíveis</option>';if(!times.length)notify('Não há horários disponíveis nessa data.')}

function financePage(){return `${head('Financeiro','Lançamentos, receitas e despesas.','<button class="btn primary" onclick="openTransaction()">+ Lançamento</button>')}<div class="grid stats">${stat('Receitas',money(db.transactions.filter(t=>t.type==='Receita').reduce((a,t)=>a+t.amount,0)),'↗')}${stat('Despesas',money(db.transactions.filter(t=>t.type==='Despesa').reduce((a,t)=>a+t.amount,0)),'↘')}${stat('Saldo',money(db.transactions.reduce((a,t)=>a+(t.type==='Receita'?t.amount:-t.amount),0)),'＄')}${stat('Lançamentos',db.transactions.length,'▤')}</div><section class="card">${table(['Tipo','Descrição','Responsável','Data','Valor'],db.transactions.map(t=>`<tr><td>${t.type}</td><td>${esc(t.description)}</td><td>${esc(t.professional)}</td><td>${t.date}</td><td>${money(t.amount)}</td></tr>`))}</section>`}
function employeeHome(){const pro=db.team.find(p=>p.name==='Rafael Lima')||db.team[0]||{name:'Rafael Lima',commission:45,photo:''},own=db.transactions.filter(t=>t.type==='Receita'&&t.professional===pro.name),rev=own.reduce((a,t)=>a+t.amount,0),mine=db.bookings.filter(b=>b.professional===pro.name);return `${head('Meu painel','Acompanhe seus próprios resultados e atendimentos.')}<div class="grid stats">${stat('Meu faturamento',money(rev),'＄')}${stat('Meus atendimentos',mine.length,'▣')}${stat('Minha comissão',money(rev*(pro.commission/100)),'％',`Simulação de ${pro.commission}%`)}${stat('Minha meta mensal',money(3000),'◎')}</div><section class="card"><div class="section-title"><h2>Meu desempenho</h2><span>Somente meus dados</span></div><div class="bar-list"><div class="bar-row"><span>Meta</span><div class="bar-track"><div class="bar-fill" style="width:${Math.min(100,rev/3000*100)}%"></div></div><b>${Math.round(rev/3000*100)}%</b></div></div></section>`}
function employeePage(){if(page==='home')return employeeHome();if(page==='mybookings'){const mine=db.bookings.filter(b=>b.professional==='Rafael Lima');return `${head('Meus atendimentos','Agenda individual do profissional.')}<section class="card">${table(['Data','Horário','Cliente','Serviço','Valor'],mine.map(b=>`<tr><td>${b.date}</td><td>${b.time}</td><td>${esc(b.client)}</td><td>${esc(b.service)}</td><td>${money(b.price)}</td></tr>`))}</section>`}if(page==='myfinance'){const mine=db.transactions.filter(t=>t.type==='Receita'&&t.professional==='Rafael Lima');return `${head('Meu faturamento','Valores associados aos seus atendimentos.')}<div class="grid stats">${stat('Faturamento bruto',money(mine.reduce((a,t)=>a+t.amount,0)),'＄')}${stat('Comissão simulada',money(mine.reduce((a,t)=>a+t.amount,0)*.45),'％')}${stat('Atendimentos',mine.length,'▣')}${stat('Comissão','45%','◎')}</div><section class="card">${table(['Descrição','Data','Valor'],mine.map(t=>`<tr><td>${esc(t.description)}</td><td>${t.date}</td><td>${money(t.amount)}</td></tr>`))}</section>`}return `${head('Meu perfil','Dados do profissional.')}<section class="card profile-card">${avatarEl('Rafael Lima',db.team.find(p=>p.name==='Rafael Lima')?.photo)}<div><b>Rafael Lima</b><div class="mini">Barbeiro • ${esc(db.company.name)} • Comissão 45%</div></div></section>`}

function clientPage(){
  const fallback=['https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=600&q=80','https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=600&q=80','https://images.unsplash.com/photo-1583001809873-a128495da465?auto=format&fit=crop&w=600&q=80'];
  const content=clientTab==='servicos'
    ?`<div class="grid service-grid">${db.services.map((s,i)=>`<article class="card service-card"><div class="service-img" style="background-image:url('${esc(s.photo||fallback[i%3])}')"></div><div class="service-body"><h3>${esc(s.name)}</h3><p>${esc(s.description||'Atendimento profissional e personalizado.')}</p><div class="service-price"><span>${money(s.price)}</span><button class="btn primary" onclick="bookService('${s.id}')">Agendar</button></div></div></article>`).join('')}</div>`
    :clientTab==='agenda'?`<section class="card">${table(['Data','Horário','Serviço','Status'],db.bookings.filter(b=>b.client==='Você').map(b=>`<tr><td>${b.date}</td><td>${b.time}</td><td>${esc(b.service)}</td><td><span class="status">${b.status}</span></td></tr>`))}</section>`
    :clientTab==='perfil'?`<section class="card"><div class="profile-card"><span class="avatar">V</span><div><b>Visitante</b><div class="mini">Cliente ${esc(db.company.name)}</div></div></div></section>`
    :`<div class="grid service-grid">${db.products.map(p=>`<article class="card service-card"><div class="service-img" style="background-image:url('${esc(p.photo||'https://images.unsplash.com/photo-1556228578-0d85b1a4d571?auto=format&fit=crop&w=600&q=80')}')"></div><div class="service-body"><h3>${esc(p.name)}</h3><p>Estoque: ${p.stock} un.</p><div class="service-price"><span>${money(p.price)}</span><span class="status">Disponível</span></div></div></article>`).join('')}</div>`;
  $('#app').innerHTML=`<div class="client-nav"><div class="brand"><div class="brand-mark">L</div>LIMA <span>HUB</span></div><div class="client-actions"><span class="mini">Área do cliente</span><button class="btn ghost" onclick="logout()">Sair</button></div></div><div class="client-wrap"><div class="client-hero"><div><div class="eyebrow">${esc(db.company.name)} • ${esc(db.company.address)}</div><h1>Seu momento de cuidado.</h1><p>${esc(db.company.description)}</p></div></div><div class="pill-tabs">${[['servicos','Serviços'],['agenda','Meus agendamentos'],['loja','Loja'],['perfil','Meu perfil']].map(([id,n])=>`<button class="${clientTab===id?'active':''}" onclick="clientTab='${id}';render()">${n}</button>`).join('')}</div><div class="section-title"><h2>${({servicos:'Escolha seu serviço',agenda:'Meus agendamentos',loja:'Produtos',perfil:'Meu perfil'})[clientTab]}</h2><span>${esc(db.company.name)}</span></div>${content}</div>`;
}

function businessSlug(){return db.company.slug||'studio-bella'}
function publicPageUrl(){return `${window.location.origin}${window.location.pathname}?empresa=${encodeURIComponent(businessSlug())}`}
function shareMyPage(){const url=publicPageUrl();const qr=`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(url)}`;modal('Compartilhar minha página',`<div class="field"><label>Link da sua página</label><input id="publicurl" readonly value="${esc(url)}"></div><div style="display:flex;justify-content:center;margin:18px 0"><img src="${qr}" alt="QR Code" width="180" height="180" style="background:white;padding:8px;border-radius:12px"></div><div class="grid two-col"><button class="btn" onclick="copyPublicLink()">Copiar link</button><button class="btn" onclick="shareWhatsApp()">Compartilhar no WhatsApp</button></div>`,'closeModal()')}
function copyPublicLink(){const input=$('#publicurl');if(navigator.clipboard?.writeText)navigator.clipboard.writeText(input.value).then(()=>notify('Link copiado!')).catch(()=>{input.select();document.execCommand('copy');notify('Link copiado!')});else{input.select();document.execCommand('copy');notify('Link copiado!')}}
function shareWhatsApp(){const url=publicPageUrl();window.open(`https://wa.me/?text=${encodeURIComponent(`Conheça nossa página no LIMA HUB: ${url}`)}`,'_blank')}

function go(p){page=p;render()}
function render(){if(!db.currentUser){loginScreen();return}if(db.currentUser==='customer'){clientPage();return}let content=db.currentUser==='owner'?ownerPage():db.currentUser==='employee'?employeePage():entrepreneurPage();shell(content)}
function modal(title,body,submit){$('#app').insertAdjacentHTML('beforeend',`<div class="modal-backdrop" id="modal"><div class="modal"><div class="modal-head"><h3>${title}</h3><button class="close" onclick="closeModal()">×</button></div>${body}<div class="modal-actions"><button class="btn" onclick="closeModal()">Cancelar</button><button class="btn primary" onclick="${submit}">Salvar</button></div></div></div>`)}
function closeModal(){$('#modal')?.remove()}

function openService(){modal('Novo serviço',`<div class="form-grid"><div class="field full"><label>Nome (ex.: Corte degradê)</label><input id="sname"></div><div class="field"><label>Categoria</label><input id="scat" value="Barbearia"></div><div class="field"><label>Preço (R$)</label><input id="sprice" type="number" step="0.01"></div><div class="field"><label>Duração (min)</label><input id="sdur" type="number" value="45"></div><div class="field full"><label>Descrição</label><input id="sdesc" placeholder="Detalhes do corte ou serviço"></div><div class="field full"><label>Foto do serviço</label><input id="sphoto" type="file" accept="image/*" onchange="previewFile(this,'spreview')"><img id="spreview" class="upload-preview" alt="Prévia do serviço"></div></div>`,'saveService()')}
async function saveService(){const name=$('#sname').value.trim(),price=Number($('#sprice').value);if(!name||price<=0){notify('Informe nome e preço válido.');return}const photo=await uploadPhoto('service-photos',$('#sphoto')?.files?.[0],'services');db.services.push({id:Date.now(),name,category:$('#scat').value||'Geral',price,duration:Number($('#sdur').value)||45,description:$('#sdesc').value.trim(),photo});save();closeModal();render();notify('Serviço salvo.')}

function openTeam(){modal('Adicionar profissional',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="tname"></div><div class="field"><label>Função</label><input id="trole"></div><div class="field"><label>Comissão (%)</label><input id="tcomm" type="number" value="40"></div><div class="field full"><label>Foto do profissional</label><input id="tphoto" type="file" accept="image/*" onchange="previewFile(this,'tpreview')"><img id="tpreview" class="upload-preview" alt="Prévia do profissional"></div></div>`,'saveTeam()')}
async function saveTeam(){const name=$('#tname').value.trim();if(!name){notify('Informe o nome.');return}const photo=await uploadPhoto('team-photos',$('#tphoto')?.files?.[0],'team');db.team.push({id:Date.now(),name,role:$('#trole').value||'Profissional',commission:Number($('#tcomm').value)||0,photo});save();closeModal();render();notify('Profissional salvo.')}

function openClient(){modal('Novo cliente',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="cname"></div><div class="field full"><label>Telefone</label><input id="cphone"></div></div>`,'saveClient()')}
function saveClient(){const name=$('#cname').value.trim();if(!name){notify('Informe o nome.');return}db.clients.push({id:Date.now(),name,phone:$('#cphone').value,visits:0});save();closeModal();render();notify('Cliente cadastrado.')}

function openProduct(){modal('Novo produto',`<div class="form-grid"><div class="field full"><label>Nome</label><input id="pname"></div><div class="field"><label>Estoque</label><input id="pstock" type="number"></div><div class="field"><label>Preço</label><input id="pprice" type="number" step="0.01"></div><div class="field full"><label>Foto do produto</label><input id="pphoto" type="file" accept="image/*" onchange="previewFile(this,'ppreview')"><img id="ppreview" class="upload-preview" alt="Prévia do produto"></div></div>`,'saveProduct()')}
async function saveProduct(){const name=$('#pname').value.trim();if(!name){notify('Informe o nome.');return}const photo=await uploadPhoto('product-photos',$('#pphoto')?.files?.[0],'products');db.products.push({id:Date.now(),name,stock:Number($('#pstock').value)||0,price:Number($('#pprice').value)||0,photo});save();closeModal();render();notify('Produto salvo.')}

function openTransaction(){modal('Novo lançamento',`<div class="form-grid"><div class="field"><label>Tipo</label><select id="xtype"><option>Receita</option><option>Despesa</option></select></div><div class="field"><label>Valor (R$)</label><input id="xamount" type="number" step="0.01"></div><div class="field full"><label>Descrição</label><input id="xdesc"></div><div class="field full"><label>Profissional responsável</label><select id="xperson"><option>Empresa</option>${db.team.map(p=>`<option>${esc(p.name)}</option>`).join('')}</select></div></div>`,'saveTransaction()')}
function saveTransaction(){const amount=Number($('#xamount').value);if(amount<=0){notify('Informe um valor válido.');return}db.transactions.push({id:Date.now(),type:$('#xtype').value,description:$('#xdesc').value||'Lançamento manual',professional:$('#xperson').value,amount,date:today()});save();closeModal();render();notify('Lançamento salvo.')}

function openBooking(){modal('Novo agendamento',`<div class="form-grid"><div class="field"><label>Cliente</label><input id="bclient"></div><div class="field"><label>Data</label><input id="bdate" type="date" value="${today()}"></div><div class="field"><label>Horário</label><input id="btime" type="time" value="14:00"></div><div class="field"><label>Serviço</label><select id="bservice">${db.services.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div><div class="field full"><label>Profissional</label><select id="bperson">${db.team.map(p=>`<option>${esc(p.name)}</option>`).join('')}</select></div></div>`,'saveBooking()')}
function saveBooking(){const s=db.services.find(x=>String(x.id)===String($('#bservice').value))||db.services[0];const b={id:Date.now(),client:$('#bclient').value||'Novo cliente',service:s.name,professional:$('#bperson').value,date:$('#bdate').value,time:$('#btime').value,price:s.price,status:'Confirmado'};const reason=availabilityReason(b.date,b.time,b.professional);if(reason){notify(reason);return}if(db.bookings.some(x=>x.date===b.date&&x.time===b.time&&x.professional===b.professional)){notify('Este profissional já possui agendamento nesse horário.');return}db.bookings.push(b);save();closeModal();render();notify('Agendamento criado.')}

function bookService(id){const s=db.services.find(x=>String(x.id)===String(id))||db.services[0],firstPro=db.team[0]?.name||'';modal('Agendar '+esc(s.name),`<div class="notice">Escolha uma data e horário disponível.</div><div class="form-grid"><div class="field full"><label>Seu nome</label><input id="guestname" value="Você"></div><div class="field"><label>Data</label><input id="guestdate" type="date" min="${today()}" value="${today()}" onchange="refreshClientTimes()"></div><div class="field"><label>Horário disponível</label><select id="guesttime">${availableTimes(today(),firstPro).map(t=>`<option>${t}</option>`).join('')||'<option value="">Sem horários disponíveis</option>'}</select></div><div class="field full"><label>Profissional</label><select id="guestpro" onchange="refreshClientTimes()">${db.team.map(p=>`<option>${esc(p.name)}</option>`).join('')}</select></div></div>`,`saveGuestBooking('${s.id}')`)}
function saveGuestBooking(id){const s=db.services.find(x=>String(x.id)===String(id))||db.services[0],date=$('#guestdate').value,time=$('#guesttime').value,professional=$('#guestpro').value,reason=availabilityReason(date,time,professional);if(reason){notify(reason);return}if(db.bookings.some(b=>b.date===date&&b.time===time&&b.professional===professional)){notify('Horário indisponível para esse profissional.');return}db.bookings.push({id:Date.now(),client:$('#guestname').value||'Você',service:s.name,professional,date,time,price:s.price,status:'Pendente'});save();closeModal();clientTab='agenda';render();notify('Solicitação registrada.')}

(async function boot(){
  if(sb){
    const {data}=await sb.auth.getSession();
    if(data?.session?.user){
      db.sessionUser={id:data.session.user.id,email:data.session.user.email};
      if(data.session.user.id===OWNER_UID)db.currentUser='owner';
    }
    await syncFromSupabase();
  }
  if(new URLSearchParams(window.location.search).has('empresa')){db.currentUser='customer';clientTab='servicos';render()}
  else if(!db.currentUser)loginScreen();
  else render();
})();
