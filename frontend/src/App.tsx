import {useEffect,useState} from 'react';
import {Anchor,Activity,Boxes,Ship,LayoutDashboard,ClipboardList,Users,Settings,Search,Bell,ChevronDown,Plus,ArrowUpRight,ArrowDownRight,Clock3,MapPin,Menu,X,LogOut,RefreshCw,CheckCircle2,AlertCircle,Trash2,Pencil,History} from 'lucide-react';

type Container={
    id:number;
    code:string;
    cargo:string;
    type:string;
    status:string;
    location:string;
    weight_tons:number;
    client:string;
    created_at?:string|null
};

type Operation={
    id:number;
    reference:string;
    kind:string;
    vessel:string;
    berth:string;
    scheduled_at:string;
    status:string;
    responsible:string;
    notes:string;
    container_code?:string|null;
    created_at?:string|null
};

type OperationHistoryRecord={
    id:number;
    operation_id:number|null;
    reference:string;
    action:'CREADA'|'ACTUALIZADA'|'ELIMINADA'|string;
    field_changed:string;
    old_value:string|null;
    new_value:string|null;
    performed_by:string;
    created_at:string;
};

type AdminUser={
    id:number;
    username:string;
    email:string;
    full_name:string;
    is_active:boolean;
    role_id:number;
    created_at:string;
};

type AdminRole={
    id:number;
    name:string;
    description?:string|null;
};

const API='/api';

// Formatea la fecha de creación de los registros en la zona horaria de Mérida.
// Se declara fuera de App porque también la utilizan componentes de tabla independientes.
function formatRecordDateTime(value?:string|null){
    if(!value) return '—';
    const hasTimezone=/Z$|[+-]\d{2}:?\d{2}$/.test(value);
    const date=new Date(hasTimezone?value:`${value}Z`);
    if(Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('es-MX',{
        timeZone:'America/Merida',
        day:'2-digit',
        month:'short',
        year:'numeric',
        hour:'2-digit',
        minute:'2-digit',
        second:'2-digit',
        hourCycle:'h23'
    }).format(date).replace(/\./g,'');
}

export default function App(){

const[token,setToken]=useState(localStorage.getItem('siglop_token')||'');
const[user,setUser]=useState<any>(JSON.parse(localStorage.getItem('siglop_user')||'null'));
const[sessionVerified,setSessionVerified]=useState(!localStorage.getItem('siglop_token'));
const[page,setPage]=useState('overview');
const[currentDate,setCurrentDate]=useState<Date>(()=>new Date());

// Actualiza el reloj del encabezado cada segundo usando la zona horaria de Mérida.
useEffect(()=>{
    const intervalId=window.setInterval(()=>setCurrentDate(new Date()),1_000);
    return ()=>window.clearInterval(intervalId);
},[]);

const currentDateLabel=new Intl.DateTimeFormat('es-MX',{
    timeZone:'America/Merida',
    day:'2-digit',
    month:'short',
    year:'numeric'
}).format(currentDate).replace(/\./g,'').toUpperCase();

const currentTimeLabel=new Intl.DateTimeFormat('es-MX',{
    timeZone:'America/Merida',
    hour:'2-digit',
    minute:'2-digit',
    second:'2-digit',
    hourCycle:'h23'
}).format(currentDate);
const[containers,setContainers]=useState<Container[]>([]);
const[ops,setOps]=useState<Operation[]>([]);
const[historyRows,setHistoryRows]=useState<OperationHistoryRecord[]>([]);
const[historyLoading,setHistoryLoading]=useState(false);
const[historyError,setHistoryError]=useState('');
const[historyReference,setHistoryReference]=useState('');
const[historyActionFilter,setHistoryActionFilter]=useState('Todas');
const[summary,setSummary]=useState<any>({});
const[opSummary,setOpSummary]=useState<any>({});
const[health,setHealth]=useState<any>({});
const[query,setQuery]=useState('');
const[modal,setModal]=useState(false);
const[containerEditModal,setContainerEditModal]=useState(false);
const[editingContainer,setEditingContainer]=useState<Container|null>(null);
const[savingContainerEdit,setSavingContainerEdit]=useState(false);
const[operationModal,setOperationModal]=useState(false);
const[operationEditModal,setOperationEditModal]=useState(false);
const[editingOperation,setEditingOperation]=useState<Operation|null>(null);
const[operationContainers,setOperationContainers]=useState<Container[]>([]);
const[operationDefaultKind,setOperationDefaultKind]=useState('Carga');
const[operationModalContext,setOperationModalContext]=useState<'operation'|'scale'>('operation');
const[vesselSearch,setVesselSearch]=useState('');
const[vesselStatusFilter,setVesselStatusFilter]=useState('Todas');
const[vesselKindFilter,setVesselKindFilter]=useState('Todas');
const[vesselDateFilter,setVesselDateFilter]=useState('');
const[savingOperation,setSavingOperation]=useState(false);
const[savingOperationEdit,setSavingOperationEdit]=useState(false);
const[notice,setNotice]=useState('');
const[mobile,setMobile]=useState(false);
const[loading,setLoading]=useState(false);
const[adminUsers,setAdminUsers]=useState<AdminUser[]>([]);
const[adminRoles,setAdminRoles]=useState<AdminRole[]>([]);
const[usersLoading,setUsersLoading]=useState(false);
const[usersError,setUsersError]=useState('');
const[userSearch,setUserSearch]=useState('');
const[userStatusFilter,setUserStatusFilter]=useState('Todos');
const[userModal,setUserModal]=useState(false);
const[editingUser,setEditingUser]=useState<AdminUser|null>(null);
const[savingUser,setSavingUser]=useState(false);
const[accountMenu,setAccountMenu]=useState<'header'|'sidebar'|null>(null);
const[profileModal,setProfileModal]=useState(false);
const[notificationsOpen,setNotificationsOpen]=useState(false);
const[readNotificationIds,setReadNotificationIds]=useState<string[]>(()=>{
    try{
        const saved=JSON.parse(localStorage.getItem('siglop_read_notifications')||'[]');
        return Array.isArray(saved)?saved:[];
    }catch{
        return [];
    }
});

// El rol se obtiene del endpoint /auth/verify; nunca se infiere del nombre de usuario.
const role = sessionVerified ? (user?.role || '') : '';
const isAdmin = role === 'Administrador';
const canManageContainers = isAdmin || role === 'Supervisor';
const canManageOperations = isAdmin || role === 'Supervisor';
const canViewHistory = isAdmin || role === 'Supervisor';

async function resolveAuthenticatedUser(accessToken:string){
    const headers={Authorization:`Bearer ${accessToken}`};

    const verifyResponse=await fetch(API+'/auth/auth/verify',{headers});
    const identity=await verifyResponse.json().catch(()=>({}));

    if(!verifyResponse.ok || !identity.username || !identity.role || identity.is_active!==true){
        throw new Error(identity.detail||'La sesión no es válida o el usuario está inactivo.');
    }

    // /me proporciona el nombre completo. Si no está disponible, se conserva el username.
    let profile:any={};
    try{
        const profileResponse=await fetch(API+'/auth/auth/me',{headers});
        if(profileResponse.ok) profile=await profileResponse.json();
    }catch{
        // La identidad y el rol ya fueron verificados; el nombre es solo informativo.
    }

    return {
        username:identity.username,
        name:profile.full_name||identity.username,
        email:profile.email||'',
        role:identity.role,
        is_active:identity.is_active,
        created_at:profile.created_at||null
    };
}

async function req(path:string,opts:any={}){

    const r=await fetch(API+path,{
        ...opts,
        headers:{
            'Content-Type':'application/json',
            ...(token?{Authorization:'Bearer '+token}:{}),
            ...(opts.headers||{})
        }
    });

    if(!r.ok){
        const e=await r.json().catch(()=>({detail:'Error de conexión'}));
        throw new Error(
            typeof e.detail==='string'
                ? e.detail
                : JSON.stringify(e.detail||'No fue posible completar la operación')
        );
    }

    return r.status===204?null:r.json();
}

async function refresh(){

    setLoading(true);

    const tasks=await Promise.allSettled([
        req('/inventory/inventory/containers'+(query?'?search='+encodeURIComponent(query):'')),
        req('/inventory/inventory/summary'),
        req('/operations/operations'),
        req('/operations/operations/summary'),
        req('/health')
    ]);

    const [c,s,o,os,h]=tasks;

    setHealth(h.status==='fulfilled'?(h.value.services||{}):{});

    if(c.status==='fulfilled'){
        setContainers(c.value);
    }else{
        setNotice('Inventario temporalmente no disponible. El resto de SIGLOP continúa operativo.');
    }

    if(s.status==='fulfilled'){
        setSummary(s.value);
    }else{
        setSummary({});
    }

    if(o.status==='fulfilled'){
        setOps(o.value);
    }else{
        setNotice('Operaciones temporalmente no disponibles. El inventario continúa operativo.');
    }

    if(os.status==='fulfilled'){
        setOpSummary(os.value);
    }else{
        setOpSummary({});
    }

    if(tasks.every(x=>x.status==='rejected')){
        setNotice('No se pudo conectar con los servicios. Comprueba Docker y el API Gateway.');
    }

    setLoading(false);
}

useEffect(()=>{
    if(token) refresh();
},[token,query]);

// No se confía en el rol guardado en localStorage: se vuelve a consultar al backend.
useEffect(()=>{
    if(!token) return;

    let cancelled=false;
    setSessionVerified(false);

    const validateSession=async()=>{
        try{
            const verifiedUser=await resolveAuthenticatedUser(token);
            if(cancelled) return;
            localStorage.setItem('siglop_user',JSON.stringify(verifiedUser));
            setUser(verifiedUser);
            setSessionVerified(true);
        }catch(error:any){
            if(cancelled) return;
            localStorage.removeItem('siglop_token');
            localStorage.removeItem('siglop_user');
            setToken('');
            setUser(null);
            setSessionVerified(true);
            setPage('overview');
            setNotice(error.message||'La sesión expiró. Inicia sesión nuevamente.');
        }
    };

    validateSession();
    return ()=>{cancelled=true;};
},[token]);

// Cierra los menús de cuenta al hacer clic fuera de ellos o presionar Escape.
useEffect(()=>{
    if(!accountMenu) return;

    const handleOutsideClick=(event:MouseEvent)=>{
        const target=event.target as HTMLElement|null;
        if(target && !target.closest('[data-account-menu-root]')){
            setAccountMenu(null);
        }
    };

    const handleEscape=(event:KeyboardEvent)=>{
        if(event.key==='Escape') setAccountMenu(null);
    };

    document.addEventListener('mousedown',handleOutsideClick);
    document.addEventListener('keydown',handleEscape);

    return ()=>{
        document.removeEventListener('mousedown',handleOutsideClick);
        document.removeEventListener('keydown',handleEscape);
    };
},[accountMenu]);

// Cierra el panel de notificaciones al hacer clic fuera o presionar Escape.
useEffect(()=>{
    if(!notificationsOpen) return;

    const handleOutsideClick=(event:MouseEvent)=>{
        const target=event.target as HTMLElement|null;
        if(target && !target.closest('[data-notifications-root]')){
            setNotificationsOpen(false);
        }
    };

    const handleEscape=(event:KeyboardEvent)=>{
        if(event.key==='Escape') setNotificationsOpen(false);
    };

    document.addEventListener('mousedown',handleOutsideClick);
    document.addEventListener('keydown',handleEscape);

    return ()=>{
        document.removeEventListener('mousedown',handleOutsideClick);
        document.removeEventListener('keydown',handleEscape);
    };
},[notificationsOpen]);

useEffect(()=>{
    if(!profileModal) return;

    const handleEscape=(event:KeyboardEvent)=>{
        if(event.key==='Escape') setProfileModal(false);
    };

    document.addEventListener('keydown',handleEscape);
    return ()=>document.removeEventListener('keydown',handleEscape);
},[profileModal]);

async function loadUsers(){
    if(!token) return;
    if(!sessionVerified || user?.role!=='Administrador'){
        setAdminUsers([]);
        setAdminRoles([]);
        setUsersError('La administración de personal está disponible únicamente para el rol Administrador.');
        return;
    }

    setUsersLoading(true);
    setUsersError('');

    try{
        const [userRows,roleRows]=await Promise.all([
            req('/auth/users/'),
            req('/auth/roles/')
        ]);

        setAdminUsers(Array.isArray(userRows)?userRows:[]);
        setAdminRoles(Array.isArray(roleRows)?roleRows:[]);

    }catch(error:any){
        setUsersError(
            error.message||'No fue posible consultar el personal. Verifica que la sesión corresponda a un Administrador.'
        );
        setAdminUsers([]);
        setAdminRoles([]);

    }finally{
        setUsersLoading(false);
    }
}

async function loadHistory(){
    if(!token) return;

    if(!sessionVerified || !canViewHistory){
        setHistoryRows([]);
        setHistoryError('El historial está disponible únicamente para Administradores y Supervisores.');
        return;
    }

    setHistoryLoading(true);
    setHistoryError('');

    try{
        const rows=await req('/operations/operations/history?limit=500');
        setHistoryRows(Array.isArray(rows)?rows:[]);
    }catch(error:any){
        setHistoryError(error.message||'No fue posible consultar el historial de operaciones.');
        setHistoryRows([]);
    }finally{
        setHistoryLoading(false);
    }
}

useEffect(()=>{
    if(token && sessionVerified && page==='users' && user?.role==='Administrador') loadUsers();
},[token,page,user?.role,sessionVerified]);

useEffect(()=>{
    if(token && sessionVerified && page==='history' && canViewHistory) void loadHistory();
},[token,page,sessionVerified,role]);

useEffect(()=>{
    if(token && sessionVerified && user && user.role!=='Administrador' && page==='users'){
        setPage('overview');
        setNotice('No tienes permisos para acceder a la administración de personal.');
    }

    if(token && sessionVerified && user && !['Administrador','Supervisor'].includes(user.role) && page==='history'){
        setPage('overview');
        setNotice('No tienes permisos para consultar el historial de operaciones.');
    }
},[token,user?.role,page,sessionVerified]);

// INICIO DE SESIÓN CORREGIDO
async function login(e:any){

    e.preventDefault();

    const fd=new FormData(e.currentTarget);

    const formData=new URLSearchParams();

    formData.append(
        'username',
        String(fd.get('username')||'').trim()
    );

    formData.append(
        'password',
        String(fd.get('password')||'')
    );

    try{

        const response=await fetch(API+'/auth/auth/login',{
            method:'POST',
            headers:{
                'Content-Type':'application/x-www-form-urlencoded'
            },
            body:formData.toString()
        });

        const data=await response.json().catch(()=>({}));

        if(!response.ok){

            const detail=data.detail;

            throw new Error(
                typeof detail==='string'
                    ? detail
                    : detail
                        ? JSON.stringify(detail)
                        : 'No fue posible iniciar sesión'
            );
        }

        if(!data.access_token){
            throw new Error('El servicio no devolvió un token de acceso');
        }

        const loggedUser=await resolveAuthenticatedUser(data.access_token);

        localStorage.setItem('siglop_token',data.access_token);
        localStorage.setItem('siglop_user',JSON.stringify(loggedUser));

        setToken(data.access_token);
        setUser(loggedUser);
        setSessionVerified(true);
        setPage('overview');
        setNotice('');

    }catch(error:any){

        setNotice(error.message||'Error al iniciar sesión');

    }
}

function logout(){

    localStorage.removeItem('siglop_token');
    localStorage.removeItem('siglop_user');

    setToken('');
    setUser(null);
    setSessionVerified(true);
    setPage('overview');
    setAccountMenu(null);
    setProfileModal(false);
}

async function createContainer(e:any){

    e.preventDefault();

    const fd=new FormData(e.currentTarget);

    const body:any=Object.fromEntries(fd.entries());

    body.weight_tons=Number(body.weight_tons);

    try{

        await req('/inventory/inventory/containers',{
            method:'POST',
            body:JSON.stringify(body)
        });

        setModal(false);
        setNotice('Contenedor registrado correctamente');

        await refresh();

    }catch(e:any){

        setNotice(e.message);

    }
}

function openEditContainer(item:Container){

    setEditingContainer(item);
    setContainerEditModal(true);

}

async function updateContainer(e:any){

    e.preventDefault();

    if(!editingContainer || savingContainerEdit) return;

    const fd=new FormData(e.currentTarget);
    const body:any=Object.fromEntries(fd.entries());

    body.cargo=String(body.cargo||'').trim();
    body.type=String(body.type||'').trim();
    body.status=String(body.status||'').trim();
    body.location=String(body.location||'').trim();
    body.client=String(body.client||'').trim();
    body.weight_tons=Number(body.weight_tons);

    if(!Number.isFinite(body.weight_tons) || body.weight_tons<0){
        setNotice('El peso debe ser un número válido mayor o igual a cero.');
        return;
    }

    try{

        setSavingContainerEdit(true);

        await req('/inventory/inventory/containers/'+editingContainer.id,{
            method:'PATCH',
            body:JSON.stringify(body)
        });

        setContainerEditModal(false);
        setEditingContainer(null);
        setNotice(`Contenedor ${editingContainer.code} actualizado correctamente`);
        await refresh();

    }catch(error:any){

        setNotice(error.message||'No fue posible actualizar el contenedor');

    }finally{

        setSavingContainerEdit(false);

    }
}

async function openOperationModal(defaultKind:string='Carga'){

    try{

        // Obtener el inventario completo, sin aplicar el filtro de búsqueda de Contenedores.
        const inventory=await req('/inventory/inventory/containers');
        setOperationContainers(inventory);
        setOperationDefaultKind(defaultKind);
        setOperationModalContext(defaultKind==='Arribo' || defaultKind==='Salida'?'scale':'operation');
        setOperationModal(true);

    }catch(error:any){

        setNotice(error.message||'No fue posible consultar el inventario para asociar un contenedor');

    }
}

async function createOperation(e:any){

    e.preventDefault();

    if(savingOperation) return;

    const fd=new FormData(e.currentTarget);
    const body:any=Object.fromEntries(fd.entries());

    body.reference=String(body.reference||'').trim();
    body.vessel=String(body.vessel||'').trim();
    body.berth=String(body.berth||'').trim();
    body.responsible=String(body.responsible||'').trim();
    body.notes=String(body.notes||'').trim();
    body.container_code=String(body.container_code||'').trim()||null;

    try{

        setSavingOperation(true);

        const created=await req('/operations/operations',{
            method:'POST',
            body:JSON.stringify(body)
        });

        setOperationModal(false);
        setNotice(`Operación ${created.reference} registrada correctamente`);
        await refresh();

    }catch(error:any){

        setNotice(error.message||'No fue posible registrar la operación');

    }finally{

        setSavingOperation(false);

    }
}

function openEditOperation(item:Operation){

    setEditingOperation(item);
    setOperationEditModal(true);

}

async function updateOperation(e:any){

    e.preventDefault();

    if(!editingOperation || savingOperationEdit) return;

    const fd=new FormData(e.currentTarget);
    const body:any=Object.fromEntries(fd.entries());

    body.status=String(body.status||'').trim();
    body.berth=String(body.berth||'').trim();
    body.responsible=String(body.responsible||'').trim();
    body.notes=String(body.notes||'').trim();

    try{

        setSavingOperationEdit(true);

        const updated=await req('/operations/operations/'+editingOperation.id,{
            method:'PATCH',
            body:JSON.stringify(body)
        });

        setOperationEditModal(false);
        setEditingOperation(null);
        setNotice(`Operación ${updated.reference} actualizada correctamente`);
        await refresh();

    }catch(error:any){

        setNotice(error.message||'No fue posible actualizar la operación');

    }finally{

        setSavingOperationEdit(false);

    }
}

async function deleteOperation(item:Operation){

    // Evitar borrar una operación todavía vinculada a un contenedor en proceso:
    // el endpoint DELETE actual no revierte el estado en Inventory Service.
    if(item.container_code && item.status!=='Finalizada'){
        setNotice(`No se puede eliminar ${item.reference} mientras esté asociada al contenedor ${item.container_code} y no esté finalizada. Finaliza primero la operación para mantener consistente el inventario.`);
        return;
    }

    const confirmed=window.confirm(
        `¿Estás seguro de eliminar la operación ${item.reference}? Esta acción no se puede deshacer.`
    );

    if(!confirmed) return;

    try{

        await req('/operations/operations/'+item.id,{
            method:'DELETE'
        });

        setNotice(`Operación ${item.reference} eliminada correctamente`);
        await refresh();

    }catch(error:any){

        setNotice(error.message||'No fue posible eliminar la operación');

    }
}

function openCreateUser(){
    setEditingUser(null);
    setUserModal(true);
}

function openEditUser(item:AdminUser){
    setEditingUser(item);
    setUserModal(true);
}

async function saveUser(e:any){
    e.preventDefault();
    if(savingUser) return;

    const fd=new FormData(e.currentTarget);
    const selectedRole=fd.get('role_id');

    try{
        setSavingUser(true);

        if(editingUser){
            const selectedActive=fd.get('is_active');
            const body={
                email:String(fd.get('email')||'').trim(),
                full_name:String(fd.get('full_name')||'').trim(),
                role_id:selectedRole===null?editingUser.role_id:Number(selectedRole),
                is_active:selectedActive===null?editingUser.is_active:selectedActive==='true'
            };

            await req('/auth/users/'+editingUser.id,{
                method:'PATCH',
                body:JSON.stringify(body)
            });

            setNotice(`Usuario ${editingUser.username} actualizado correctamente`);

        }else{
            const body={
                username:String(fd.get('username')||'').trim(),
                email:String(fd.get('email')||'').trim(),
                password:String(fd.get('password')||''),
                full_name:String(fd.get('full_name')||'').trim(),
                role_id:Number(selectedRole)
            };

            await req('/auth/users/',{
                method:'POST',
                body:JSON.stringify(body)
            });

            setNotice(`Usuario ${body.username} registrado correctamente`);
        }

        setUserModal(false);
        setEditingUser(null);
        await loadUsers();

    }catch(error:any){
        setNotice(error.message||'No fue posible guardar el usuario');

    }finally{
        setSavingUser(false);
    }
}

async function toggleUserActive(item:AdminUser){
    if(item.username===user?.username){
        setNotice('No puedes desactivar tu propia cuenta mientras tienes la sesión iniciada.');
        return;
    }

    const nextState=!item.is_active;
    const action=nextState?'activar':'desactivar';
    const confirmed=window.confirm(`¿Deseas ${action} la cuenta de ${item.username}?`);
    if(!confirmed) return;

    try{
        await req('/auth/users/'+item.id,{
            method:'PATCH',
            body:JSON.stringify({is_active:nextState})
        });

        setNotice(`Cuenta de ${item.username} ${nextState?'activada':'desactivada'} correctamente`);
        await loadUsers();

    }catch(error:any){
        setNotice(error.message||`No fue posible ${action} la cuenta`);
    }
}

async function changeStatus(item:Container,status:string){

    try{

        await req('/inventory/inventory/containers/'+item.id,{
            method:'PATCH',
            body:JSON.stringify({status})
        });

        refresh();

    }catch(e:any){

        setNotice(e.message);

    }
}

// ELIMINAR CONTENEDOR
async function deleteContainer(item:Container){

    const confirmed=window.confirm(
        `¿Estás seguro de eliminar el contenedor ${item.code}? Esta acción no se puede deshacer.`
    );

    if(!confirmed) return;

    try{

        await req('/inventory/inventory/containers/'+item.id,{
            method:'DELETE'
        });

        setNotice(`Contenedor ${item.code} eliminado correctamente`);
        await refresh();

    }catch(e:any){

        setNotice(e.message||'No fue posible eliminar el contenedor');

    }
}

// Datos del módulo Escalas y buques: se derivan de operaciones que ya tienen un buque asociado.
// No se duplica información ni se crea una tabla independiente para las escalas.
const vesselOperations = ops.filter(o => Boolean((o.vessel||'').trim()));
const filteredVesselOperations = vesselOperations.filter(o => {
    const text = `${o.vessel} ${o.reference}`.toLowerCase();
    const matchesSearch = text.includes(vesselSearch.trim().toLowerCase());
    const matchesStatus = vesselStatusFilter === 'Todas' || o.status === vesselStatusFilter;
    const matchesKind = vesselKindFilter === 'Todas' || o.kind === vesselKindFilter;
    const matchesDate = !vesselDateFilter || (o.scheduled_at||'').slice(0,10) === vesselDateFilter;
    return matchesSearch && matchesStatus && matchesKind && matchesDate;
});
const vesselCount = new Set(vesselOperations.map(o => o.vessel.trim().toLowerCase())).size;
const arrivalCount = vesselOperations.filter(o => o.kind === 'Arribo').length;
const departureCount = vesselOperations.filter(o => o.kind === 'Salida').length;
const vesselActiveCount = vesselOperations.filter(o => o.status === 'En ejecución').length;

// ==========================================
// DATOS PARA LAS GRÁFICAS DEL DASHBOARD
// ==========================================

// 1. Distribución del inventario por estado

const inventoryStatusDefinitions = [
    { label: 'En patio', color: '#087F79' },
    { label: 'En operación', color: '#4D83B8' },
    { label: 'En inspección', color: '#D98242' },
    { label: 'Programado para salida', color: '#D6A34D' },
    { label: 'Despachado', color: '#258A68' }
];

const inventoryStatusData = inventoryStatusDefinitions
    .map(item => ({
        ...item,
        count: containers.filter(c => c.status === item.label).length
    }))
    .filter(item => item.count > 0);

const inventoryStatusTotal = inventoryStatusData.reduce(
    (total, item) => total + item.count,
    0
);


// 2. Comparación de arribos y salidas

const arrivalDepartureData = [
    {
        label: 'Arribos',
        count: ops.filter(o => o.kind === 'Arribo').length,
        color: '#087F79'
    },
    {
        label: 'Salidas',
        count: ops.filter(o => o.kind === 'Salida').length,
        color: '#D6A34D'
    }
];

const arrivalDepartureMax = Math.max(
    1,
    ...arrivalDepartureData.map(item => item.count)
);


// 3. Operaciones programadas por fecha

const scheduledCounts = new Map<string, number>();

ops.forEach(operation => {
    const day = (operation.scheduled_at || '').slice(0, 10);

    if (day) {
        scheduledCounts.set(
            day,
            (scheduledCounts.get(day) || 0) + 1
        );
    }
});

const scheduledByDay = Array.from(scheduledCounts.entries())
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .slice(-6)
    .map(([day, count]) => ({
        day,
        count,
        label: new Date(`${day}T12:00:00`).toLocaleDateString(
            'es-MX',
            { day: '2-digit', month: 'short' }
        )
    }));

const scheduledByDayMax = Math.max(
    1,
    ...scheduledByDay.map(item => item.count)
);

const filteredAdminUsers=adminUsers.filter(item=>{
    const text=`${item.username} ${item.full_name} ${item.email}`.toLowerCase();
    const matchesSearch=text.includes(userSearch.trim().toLowerCase());
    const matchesStatus=userStatusFilter==='Todos'
        || (userStatusFilter==='Activos' && item.is_active)
        || (userStatusFilter==='Inactivos' && !item.is_active);
    return matchesSearch && matchesStatus;
});

const filteredHistoryRows=historyRows.filter(item=>{
    const matchesReference=item.reference.toLowerCase().includes(historyReference.trim().toLowerCase());
    const matchesAction=historyActionFilter==='Todas'||item.action===historyActionFilter;
    return matchesReference && matchesAction;
});

const createdHistoryCount=historyRows.filter(item=>item.action==='CREADA').length;
const updatedHistoryCount=historyRows.filter(item=>item.action==='ACTUALIZADA').length;
const deletedHistoryCount=historyRows.filter(item=>item.action==='ELIMINADA').length;

function formatHistoryValue(value:string|null){
    if(value===null || value==='') return '—';
    try{
        return JSON.stringify(JSON.parse(value),null,2);
    }catch{
        return value;
    }
}

function formatHistoryDate(value:string){
    const hasTimezone=/Z$|[+-]\d{2}:?\d{2}$/.test(value);
    const date=new Date(hasTimezone?value:`${value}Z`);
    return Number.isNaN(date.getTime())?value:date.toLocaleString('es-MX');
}

const activeAdminUsers=adminUsers.filter(item=>item.is_active).length;
const inactiveAdminUsers=adminUsers.length-activeAdminUsers;
const getRoleName=(roleId:number)=>adminRoles.find(role=>role.id===roleId)?.name||`Rol ${roleId}`;

// Avisos derivados del estado actual de los microservicios; no se generan datos ficticios.
const notificationItems = [
    ...ops
        .filter(item=>item.status==='En ejecución')
        .map(item=>({
            id:`operation-${item.id}-${item.status}`,
            title:`Operación en ejecución: ${item.reference}`,
            description:`${item.kind} · ${item.vessel} · ${item.berth}`,
            page:'operations' as const
        })),
    ...containers
        .filter(item=>item.status==='En inspección')
        .map(item=>({
            id:`container-${item.id}-${item.status}`,
            title:`Contenedor en inspección: ${item.code}`,
            description:`${item.cargo} · ${item.location}`,
            page:'containers' as const
        }))
].slice(0,8);

const unreadNotificationCount=notificationItems.filter(item=>!readNotificationIds.includes(item.id)).length;

function markNotificationRead(id:string){
    setReadNotificationIds(previous=>{
        const next=previous.includes(id)?previous:[...previous,id];
        localStorage.setItem('siglop_read_notifications',JSON.stringify(next));
        return next;
    });
}

function markAllNotificationsRead(){
    const allIds=notificationItems.map(item=>item.id);
    setReadNotificationIds(previous=>{
        const next=Array.from(new Set([...previous,...allIds]));
        localStorage.setItem('siglop_read_notifications',JSON.stringify(next));
        return next;
    });
}

// PANTALLA DE INICIO DE SESIÓN
if(!token){

return(

<div className="login-shell">
    <style>{`
        html, body, #root {
            width: 100% !important;
            min-width: 100% !important;
            min-height: 100% !important;
            margin: 0 !important;
        }
        .login-shell {
            position: relative !important;
            display: block !important;
            width: 100vw !important;
            min-height: 100vh !important;
            height: 100vh !important;
            overflow: hidden !important;
            isolation: isolate !important;
        }
        .login-shell .login-art {
            position: absolute !important;
            inset: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            min-height: 100vh !important;
            max-width: none !important;
            margin: 0 !important;
            z-index: 0 !important;
            box-sizing: border-box !important;
        }
        /* El formulario queda en el sector derecho, centrado en la ventana completa. */
        .login-shell .login-panel {
            position: fixed !important;
            inset: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            min-height: 100vh !important;
            display: block !important;
            padding: 0 !important;
            box-sizing: border-box !important;
            background: transparent !important;
            z-index: 100 !important;
            pointer-events: none !important;
        }
        .login-shell .login-card {
            position: absolute !important;
            left: 75% !important;
            top: 50% !important;
            transform: translate(-50%, -50%) !important;
            width: min(420px, 30vw) !important;
            min-width: 340px !important;
            max-width: 420px !important;
            max-height: calc(100vh - 48px) !important;
            overflow-y: auto !important;
            box-sizing: border-box !important;
            margin: 0 !important;
            padding: 32px 36px !important;
            pointer-events: auto !important;
            background: rgba(255, 255, 255, 0.97) !important;
            border: 1px solid rgba(255, 255, 255, 0.75) !important;
            border-radius: 20px !important;
            box-shadow: 0 18px 48px rgba(0, 20, 32, 0.28) !important;
            color: #17384b !important;
        }
        .login-shell .login-copy {
            position: absolute !important;
            left: 50% !important;
            bottom: 14px !important;
            transform: translateX(-50%) !important;
            width: calc(100% - 24px) !important;
            text-align: center !important;
            color: #ffffff !important;
            text-shadow: 0 1px 5px rgba(0, 20, 32, .9) !important;
            pointer-events: none !important;
        }
        /* Contraste del contenido institucional sobre la fotografía. */
        .login-shell .login-art .brand,
        .login-shell .login-art .brand > span,
        .login-shell .login-art .brand small,
        .login-shell .login-art .login-message h1,
        .login-shell .login-art .login-message p,
        .login-shell .login-art .login-message .login-stats small,
        .login-shell .login-art .project-credits,
        .login-shell .login-art .login-footer {
            color: #ffffff !important;
            text-shadow: 0 1px 5px rgba(0, 20, 32, .9) !important;
        }
        .login-shell .login-art .login-message .eyebrow,
        .login-shell .login-art .project-credits span[style*="55d4c5"] {
            color: #65f0dc !important;
            text-shadow: 0 1px 5px rgba(0, 20, 32, .95) !important;
        }
        .login-shell .login-art .login-message .login-stats b {
            color: #65f0dc !important;
            text-shadow: 0 1px 5px rgba(0, 20, 32, .95) !important;
        }
        .login-shell .login-art .project-credits h3,
        .login-shell .login-art .project-credits span {
            text-shadow: 0 1px 4px rgba(0, 20, 32, .9) !important;
        }
        /* Tarjeta blanca para el formulario; se conserva su posición y dimensiones. */
        .login-shell .login-card .eyebrow {
            color: #b87519 !important;
            text-shadow: none !important;
        }
        .login-shell .login-card h2 {
            color: #17384b !important;
            text-shadow: none !important;
        }
        .login-shell .login-card p,
        .login-shell .login-card label {
            color: #526b7b !important;
            text-shadow: none !important;
        }
        .login-shell .login-card .demo-note {
            color: #66818d !important;
            text-shadow: none !important;
        }
        .login-shell .login-card input {
            color: #17384b !important;
            background: #ffffff !important;
            border-color: #d6e2e8 !important;
            box-shadow: 0 2px 10px rgba(0, 20, 32, .18) !important;
        }
        .login-shell .login-card input::placeholder {
            color: #718492 !important;
            opacity: 1 !important;
        }
        @media (max-width: 760px) {
            .login-shell {
                min-height: 100svh !important;
                height: auto !important;
                overflow: auto !important;
            }
            .login-shell .login-art {
                position: relative !important;
                min-height: 100svh !important;
                height: auto !important;
                padding-bottom: 30px !important;
            }
            .login-shell .login-panel {
                position: absolute !important;
                inset: 0 !important;
                min-height: 100svh !important;
                height: auto !important;
            }
            .login-shell .login-card {
                left: 50% !important;
                top: 50% !important;
                transform: translate(-50%, -50%) !important;
                width: min(420px, calc(100vw - 32px)) !important;
                min-width: 0 !important;
                padding: 28px 24px !important;
            }
            .login-shell .login-copy {
                display: none !important;
            }
        }
    `}</style>

    <div className="login-art">

        <div className="brand">

            <span className="brand-icon">
                <Anchor/>
            </span>

            <span>
                SIGLOP
                <small>PLATAFORMA DE OPERACIONES PORTUARIAS</small>
                <small>Puerto Progreso, Yucatán México</small>
            </span>

        </div>

        <div className="login-message">



            <div className="eyebrow">
                CONTROL INTEGRAL DE TERMINAL
            </div>

            <h1>
                El Puerto<br/>
                Progreso<br/>
                <em>en movimiento.</em>
            </h1>

            <p>
                Una visión unificada de activos, escalas y operaciones para una terminal más eficiente.
            </p>

            <div className="login-info-row" style={{ width: '100%', marginTop: '26px' }}>

                {/* Indicadores de la plataforma */}
                <div
                    className="login-stats"
                    style={{
                        display: 'flex',
                        justifyContent: 'flex-start',
                        alignItems: 'flex-start',
                        gap: '34px',
                        marginTop: '0',
                        width: '100%'
                    }}
                >
                    <div>
                        <b>24/7</b>
                        <small>Monitoreo operativo</small>
                    </div>

                    <div>
                        <b>360°</b>
                        <small>Trazabilidad logística</small>
                    </div>
                </div>

                {/* Créditos académicos debajo de los indicadores */}
                <section
                    className="project-credits"
                    aria-label="Información académica del proyecto"
                    style={{
                        color: '#ffffff',
                        width: '100%',
                        maxWidth: '590px',
                        marginTop: '28px',
                        lineHeight: '1.5'
                    }}
                >
                    <div style={{ marginBottom: '17px' }}>
                        <span style={{
                            display: 'block',
                            color: '#55d4c5',
                            fontSize: '10px',
                            fontWeight: 700,
                            letterSpacing: '2.2px',
                            textTransform: 'uppercase',
                            marginBottom: '7px'
                        }}>
                            Proyecto académico
                        </span>
                        <h3 style={{
                            margin: '0 0 3px',
                            color: '#ffffff',
                            fontSize: '17px',
                            fontWeight: 700,
                            letterSpacing: '0.1px',
                            lineHeight: '1.35'
                        }}>
                            Instituto Tecnológico Superior Progreso
                        </h3>
                        <span style={{
                            color: 'rgba(255,255,255,0.76)',
                            fontSize: '13px',
                            fontWeight: 400,
                            letterSpacing: '0.3px'
                        }}>
                            Programación Web
                        </span>
                    </div>

                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                        columnGap: '28px',
                        rowGap: '13px'
                    }}>
                        <div>
                            <span style={{
                                display: 'block',
                                color: '#55d4c5',
                                fontSize: '9px',
                                fontWeight: 700,
                                letterSpacing: '1.8px',
                                marginBottom: '4px'
                            }}>
                                DOCENTE
                            </span>
                            <span style={{
                                display: 'block',
                                color: 'rgba(255,255,255,0.94)',
                                fontSize: '12px',
                                fontWeight: 500
                            }}>
                                Mtro. Ulises Morales Ramírez
                            </span>
                        </div>

                        <div>
                            <span style={{
                                display: 'block',
                                color: '#55d4c5',
                                fontSize: '9px',
                                fontWeight: 700,
                                letterSpacing: '1.8px',
                                marginBottom: '4px'
                            }}>
                                ALUMNOS
                            </span>
                            <span style={{
                                display: 'block',
                                color: 'rgba(255,255,255,0.94)',
                                fontSize: '12px',
                                fontWeight: 500
                            }}>
                                Irineo Córdova Pech
                            </span>
                            <span style={{
                                display: 'block',
                                color: 'rgba(255,255,255,0.94)',
                                fontSize: '12px',
                                fontWeight: 500
                            }}>
                                Nelinda Gutiérrez Calderón
                            </span>
                        </div>
                    </div>
                </section>

            </div>

        </div>


        <div className="login-footer">
    SIGLOP · SISTEMA INTEGRAL DE GESTIÓN DE LOGÍSTICA PORTUARIA

    <span style={{
        display: 'block',
        marginTop: '10px',
        fontSize: '14px',
        fontWeight: '700',
        letterSpacing: '3px'
    }}>
        SuperNeo
    </span>
</div>

    </div>

    <div className="login-panel">

        <form className="login-card" onSubmit={login}>

            <div className="mobile-brand">
                <Anchor/> SIGLOP
            </div>

            <div className="eyebrow">
                PORTAL DE OPERACIONES
            </div>

            <h2>Bienvenido de vuelta</h2>

            <p>
                Ingresa tus credenciales para acceder al centro de control.
            </p>

            <label>
                Usuario
                <input
                    name="username"
                    type="text"
                    placeholder="Ingresa tu usuario"
                    autoComplete="username"
                    required
                />
            </label>

            <label>
                Contraseña
                <input
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                />
            </label>

            <button className="primary full">
                Ingresar al sistema
                <ArrowUpRight size={17}/>
            </button>

            <div className="demo-note">
                <CheckCircle2 size={15}/>
                Acceso autenticado con control de roles
            </div>

    {notice&&(
                <div className="error">
                    {notice}
                </div>
            )}

        </form>

        <div className="login-copy">
            © 2026 SIGLOP · Plataforma de gestión portuaria
            © SuperNeo 2026
        </div>

    </div>

</div>

);

}

// PANEL PRINCIPAL
return(

<div className="app-shell">
    <style>{`@keyframes siglop-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

    <aside className={'sidebar '+(mobile?'show':'')}>

        <div className="brand">

            <span className="brand-icon">
                <Anchor/>
            </span>

            <span>
                SIGLOP
                <small>OPERACIONES PORTUARIAS</small>
            </span>

            <button
                className="close-nav"
                onClick={()=>setMobile(false)}
            >
                <X/>
            </button>

        </div>

        <div className="nav-label">
            Menú
        </div>

        <button
            className={'nav-item '+(page==='overview'?'active':'')}
            onClick={()=>{setPage('overview');setMobile(false)}}
        >
            <LayoutDashboard/> Resumen general
        </button>

        <div className="nav-label">
            GESTIÓN PORTUARIA
        </div>

        <button
            className={'nav-item '+(page==='containers'?'active':'')}
            onClick={()=>{setPage('containers');setMobile(false)}}
        >
            <Boxes/> Contenedores
            <span className="nav-count">{summary.total||0}</span>
        </button>

        <button
            className={'nav-item '+(page==='operations'?'active':'')}
            onClick={()=>{setPage('operations');setMobile(false)}}
        >
            <ClipboardList/> Operaciones
        </button>

        {canViewHistory && (
            <button
                className={'nav-item '+(page==='history'?'active':'')}
                onClick={()=>{setPage('history');setMobile(false)}}
            >
                <History/> Historial de operaciones
            </button>
        )}

        <button
            className={'nav-item '+(page==='vessels'?'active':'')}
            onClick={()=>{setPage('vessels');setMobile(false)}}
        >
            <Ship/> Escalas y buques
        </button>

        {isAdmin && (
            <button
                className={'nav-item '+(page==='users'?'active':'')}
                onClick={()=>{setPage('users');setMobile(false)}}
            >
                <Users/> Personal
            </button>
        )}

        <div className="sidebar-bottom">

            <div className="system-status">
                <span className="pulse"/>
                SISTEMA OPERATIVO
                <small>
                    Servicios conectados: {Object.values(health).filter(x=>x==='online').length}/3
                </small>
            </div>

            <button className="nav-item" onClick={logout}>
                <LogOut/> Cerrar sesión
            </button>

            <div data-account-menu-root style={{position:'relative',width:'100%'}}>
                <button
                    type="button"
                    className="profile"
                    onClick={()=>setAccountMenu(accountMenu==='sidebar'?null:'sidebar')}
                    aria-label="Abrir menú de cuenta"
                    aria-haspopup="menu"
                    aria-expanded={accountMenu==='sidebar'}
                    style={{
                        width:'100%',
                        border:0,
                        background:'transparent',
                        color:'inherit',
                        font:'inherit',
                        textAlign:'left',
                        cursor:'pointer'
                    }}
                >
                    <div className="avatar">
                        {user?.name?.slice(0,1)||'A'}
                    </div>

                    <div>
                        <b>{user?.name||user?.username||'Usuario'}</b>
                        <small>{user?.role||'Verificando rol...'}</small>
                    </div>

                    <ChevronDown
                        size={15}
                        style={{
                            marginLeft:'auto',
                            transform:accountMenu==='sidebar'?'rotate(180deg)':'none',
                            transition:'transform .18s ease'
                        }}
                    />
                </button>

                {accountMenu==='sidebar' && (
                    <div
                        role="menu"
                        aria-label="Opciones de cuenta"
                        style={{
                            position:'absolute',
                            left:0,
                            bottom:'calc(100% + 8px)',
                            width:'100%',
                            minWidth:'220px',
                            boxSizing:'border-box',
                            padding:'8px',
                            background:'#ffffff',
                            border:'1px solid #dbe5ec',
                            borderRadius:'10px',
                            boxShadow:'0 12px 30px rgba(7,31,49,.22)',
                            zIndex:1200
                        }}
                    >
                        <div style={{padding:'8px 10px 10px',borderBottom:'1px solid #edf1f4',marginBottom:'5px'}}>
                            <strong style={{display:'block',fontSize:'13px',color:'#173247'}}>{user?.name||user?.username||'Usuario'}</strong>
                            <small style={{display:'block',fontSize:'11px',color:'#718096',marginTop:'3px'}}>{user?.role||'Rol no disponible'}</small>
                        </div>
                        <button
                            type="button"
                            role="menuitem"
                            onClick={()=>{setAccountMenu(null);setProfileModal(true)}}
                            style={{display:'block',width:'100%',border:0,borderRadius:'7px',padding:'10px',background:'transparent',color:'#29445a',textAlign:'left',fontSize:'13px',cursor:'pointer'}}
                        >
                            Mi perfil
                        </button>
                        <button
                            type="button"
                            role="menuitem"
                            onClick={logout}
                            style={{display:'block',width:'100%',border:0,borderRadius:'7px',padding:'10px',background:'transparent',color:'#b42318',textAlign:'left',fontSize:'13px',cursor:'pointer'}}
                        >
                            Cerrar sesión
                        </button>
                    </div>
                )}
            </div>

        </div>

    </aside>

    <main className="main">

        <header className="topbar">

            <button
                className="hamb"
                onClick={()=>setMobile(true)}
            >
                <Menu/>
            </button>

            <div className="breadcrumb">
                Terminal principal <span>/</span>
                <b>
                    {page==='overview'?'Resumen':page==='containers'?'Contenedores':page==='operations'?'Operaciones':page==='history'?'Historial de operaciones':page==='vessels'?'Escalas y buques':'Personal'}
                </b>
            </div>

            <div className="top-actions">

                <div className="live">
                    <i/> EN VIVO
                </div>

                <button
                    type="button"
                    className="icon-btn"
                    onClick={()=>{void refresh()}}
                    disabled={loading}
                    title={loading?'Actualizando información...':'Actualizar información'}
                    aria-label="Actualizar información"
                    style={{opacity:loading?0.55:1,cursor:loading?'wait':'pointer'}}
                >
                    <RefreshCw size={17} style={{animation:loading?'siglop-spin 1s linear infinite':undefined}}/>
                </button>

                <div data-notifications-root style={{position:'relative'}}>
                    <button
                        type="button"
                        className="icon-btn notification"
                        onClick={()=>setNotificationsOpen(value=>!value)}
                        title="Ver notificaciones"
                        aria-label={`Notificaciones${unreadNotificationCount?`, ${unreadNotificationCount} sin leer`:''}`}
                        aria-haspopup="dialog"
                        aria-expanded={notificationsOpen}
                        style={{position:'relative'}}
                    >
                        <Bell size={18}/>
                        {unreadNotificationCount>0 && (
                            <span style={{
                                position:'absolute',top:'-4px',right:'-4px',minWidth:'16px',height:'16px',
                                padding:'0 3px',boxSizing:'border-box',display:'inline-flex',alignItems:'center',
                                justifyContent:'center',borderRadius:'999px',background:'#e5484d',color:'#ffffff',
                                border:'2px solid #ffffff',fontSize:'9px',lineHeight:1,fontWeight:700
                            }}>
                                {unreadNotificationCount>9?'9+':unreadNotificationCount}
                            </span>
                        )}
                    </button>

                    {notificationsOpen && (
                        <div
                            role="dialog"
                            aria-label="Notificaciones de SIGLOP"
                            style={{
                                position:'absolute',top:'calc(100% + 12px)',right:0,
                                width:'min(360px, calc(100vw - 28px))',
                                maxHeight:'min(430px, calc(100vh - 110px))',overflowY:'auto',boxSizing:'border-box',
                                padding:'12px',background:'#ffffff',border:'1px solid #dbe5ec',borderRadius:'12px',
                                boxShadow:'0 14px 36px rgba(7,31,49,.18)',zIndex:1300
                            }}
                        >
                            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'12px',padding:'2px 2px 10px',borderBottom:'1px solid #edf1f4'}}>
                                <div>
                                    <strong style={{display:'block',fontSize:'14px',color:'#173247'}}>Notificaciones</strong>
                                    <small style={{fontSize:'11px',color:'#718096'}}>
                                        {unreadNotificationCount?`${unreadNotificationCount} sin leer`:'Todo al día'}
                                    </small>
                                </div>
                                <div style={{display:'flex',alignItems:'center',gap:'8px'}}>
                                    {unreadNotificationCount>0 && (
                                        <button
                                            type="button"
                                            onClick={markAllNotificationsRead}
                                            style={{border:0,background:'transparent',color:'#078b83',fontSize:'11px',fontWeight:700,cursor:'pointer',padding:'5px'}}
                                        >Marcar leídas</button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={()=>setNotificationsOpen(false)}
                                        aria-label="Cerrar notificaciones"
                                        style={{border:0,background:'transparent',color:'#718096',cursor:'pointer',padding:'4px',display:'flex'}}
                                    ><X size={16}/></button>
                                </div>
                            </div>

                            {notificationItems.length===0 ? (
                                <div style={{padding:'28px 12px',textAlign:'center',color:'#718096'}}>
                                    <Bell size={24} style={{margin:'0 auto 9px',opacity:.45}}/>
                                    <strong style={{display:'block',fontSize:'13px',color:'#29445a'}}>No hay notificaciones nuevas</strong>
                                    <small style={{fontSize:'11px'}}>Cuando haya operaciones en ejecución o contenedores en inspección, aparecerán aquí.</small>
                                </div>
                            ) : (
                                <div style={{paddingTop:'6px'}}>
                                    {notificationItems.map(item=>{
                                        const isRead=readNotificationIds.includes(item.id);
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={()=>{
                                                    markNotificationRead(item.id);
                                                    setPage(item.page);
                                                    setNotificationsOpen(false);
                                                    setMobile(false);
                                                }}
                                                style={{width:'100%',display:'block',border:0,borderRadius:'8px',background:isRead?'#ffffff':'#f0f9f8',padding:'10px',textAlign:'left',cursor:'pointer',marginTop:'5px'}}
                                            >
                                                <span style={{display:'flex',alignItems:'flex-start',gap:'8px'}}>
                                                    <span style={{width:'7px',height:'7px',borderRadius:'50%',background:isRead?'#cbd5e0':'#0d9488',marginTop:'5px',flex:'0 0 7px'}}/>
                                                    <span>
                                                        <strong style={{display:'block',fontSize:'12px',color:'#173247',fontWeight:isRead?600:700}}>{item.title}</strong>
                                                        <small style={{display:'block',fontSize:'11px',color:'#718096',marginTop:'4px',lineHeight:1.4}}>{item.description}</small>
                                                        <small style={{display:'block',fontSize:'10px',color:'#078b83',marginTop:'5px'}}>Ver módulo →</small>
                                                    </span>
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                            <div style={{borderTop:'1px solid #edf1f4',marginTop:'8px',padding:'9px 3px 0',fontSize:'10px',color:'#8795a3'}}>
                                Avisos generados a partir del estado actual de Inventario y Operaciones.
                            </div>
                        </div>
                    )}
                </div>

                <div data-account-menu-root style={{position:'relative'}}>
                    <button
                        type="button"
                        className="top-user"
                        onClick={()=>setAccountMenu(accountMenu==='header'?null:'header')}
                        aria-label="Abrir menú de cuenta"
                        aria-haspopup="menu"
                        aria-expanded={accountMenu==='header'}
                        style={{
                            border:0,
                            padding:0,
                            background:'transparent',
                            color:'inherit',
                            font:'inherit',
                            cursor:'pointer'
                        }}
                    >
                        <div className="avatar">
                            {user?.name?.slice(0,1)||'A'}
                        </div>

                        <span>{user?.name||user?.username||'Usuario'}</span>

                        <ChevronDown
                            size={14}
                            style={{
                                transform:accountMenu==='header'?'rotate(180deg)':'none',
                                transition:'transform .18s ease'
                            }}
                        />
                    </button>

                    {accountMenu==='header' && (
                        <div
                            role="menu"
                            aria-label="Opciones de cuenta"
                            style={{
                                position:'absolute',
                                top:'calc(100% + 12px)',
                                right:0,
                                width:'230px',
                                padding:'8px',
                                boxSizing:'border-box',
                                background:'#ffffff',
                                border:'1px solid #dbe5ec',
                                borderRadius:'10px',
                                boxShadow:'0 12px 30px rgba(7,31,49,.16)',
                                zIndex:1200
                            }}
                        >
                            <div style={{padding:'8px 10px 10px',borderBottom:'1px solid #edf1f4',marginBottom:'5px'}}>
                                <strong style={{display:'block',fontSize:'13px',color:'#173247'}}>{user?.name||user?.username||'Usuario'}</strong>
                                <small style={{display:'block',fontSize:'11px',color:'#718096',marginTop:'3px'}}>{user?.role||'Rol no disponible'}</small>
                            </div>
                            <button
                                type="button"
                                role="menuitem"
                                onClick={()=>{setAccountMenu(null);setProfileModal(true)}}
                                style={{display:'block',width:'100%',border:0,borderRadius:'7px',padding:'10px',background:'transparent',color:'#29445a',textAlign:'left',fontSize:'13px',cursor:'pointer'}}
                            >
                                Mi perfil
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                onClick={logout}
                                style={{display:'block',width:'100%',border:0,borderRadius:'7px',padding:'10px',background:'transparent',color:'#b42318',textAlign:'left',fontSize:'13px',cursor:'pointer'}}
                            >
                                Cerrar sesión
                            </button>
                        </div>
                    )}
                </div>

            </div>

        </header>

        <div className="content">

            <div className="page-heading">

                <div>

                    <div className="eyebrow">
                        CENTRO DE CONTROL
                    </div>

                    <h1>
                        {page==='overview'?'Resumen operativo':page==='containers'?'Control de contenedores':page==='operations'?'Operaciones de terminal':page==='history'?'Historial de operaciones':page==='vessels'?'Escalas y buques':'Gestión de personal'}
                    </h1>

                    <p>
                        {page==='overview'?'Monitorea el pulso de la terminal y coordina las actividades del puerto.':page==='history'?'Consulta los cambios realizados sobre las operaciones y conserva la evidencia de cada evento.':'Consulta y administra la información operativa de la terminal portuaria.'}
                    </p>

                </div>

                <div className="heading-actions">

                    <span className="date-chip">
                        <Clock3 size={15}/> {currentDateLabel} <span className="date-chip-separator" aria-hidden="true" style={{opacity:0.55,margin:'0 2px'}}>·</span> <time aria-label="Hora actual de Mérida" title="Reloj actualizado en tiempo real">{currentTimeLabel}</time>
                    </span>

                    {page === 'containers' && canManageContainers && (
                        <button
                            className="primary"
                            type="button"
                            onClick={() => setModal(true)}
                        >
                            <Plus size={17}/> Nuevo contenedor
                        </button>
                    )}

                    {page === 'operations' && (
                        <button
                            className="primary"
                            type="button"
                            onClick={()=>openOperationModal('Carga')}
                        >
                            <Plus size={17}/> Nueva operación
                        </button>
                    )}

                    {page === 'history' && canViewHistory && (
                        <button
                            className="primary"
                            type="button"
                            onClick={()=>void loadHistory()}
                            disabled={historyLoading}
                            style={{opacity:historyLoading?0.65:1}}
                        >
                            <RefreshCw size={16} style={{animation:historyLoading?'siglop-spin 1s linear infinite':undefined}}/> Actualizar historial
                        </button>
                    )}

                    {page === 'vessels' && (
                        <button
                            className="primary"
                            type="button"
                            onClick={()=>openOperationModal('Arribo')}
                        >
                            <Plus size={17}/> Nueva escala
                        </button>
                    )}

                    {page === 'users' && isAdmin && (
                        <button
                            className="primary"
                            type="button"
                            onClick={openCreateUser}
                            disabled={usersLoading || adminRoles.length===0}
                            title={adminRoles.length===0?'No se pudieron cargar los roles':'Registrar un usuario'}
                        >
                            <Plus size={17}/> Nuevo usuario
                        </button>
                    )}

                </div>

            </div>

            {page==='overview'&&(

                <>

                    <div className="hero-banner">

                        <div>

                            <div className="eyebrow light">
                                INDICADORES DE TERMINAL
                                <span className="live-tag">● ACTUALIZADO</span>
                            </div>

                            <h2>
                                La operación fluye.<br/>
                                <em>Nosotros la conectamos.</em>
                            </h2>

                            <p>
                                Vista consolidada de movimientos, inventario y actividad portuaria.
                            </p>

                        </div>

                        <div className="hero-graphic">

                            <div className="orbit orbit-one"/>
                            <div className="orbit orbit-two"/>

                            <Ship size={76} strokeWidth={1}/>

                            <span className="graphic-label">
                                CONTROL PORTUARIO
                            </span>

                        </div>

                    </div>

                    <div className="metrics">

                        <Metric icon={<Boxes/>} label="CONTENEDORES REGISTRADOS" value={summary.total??'—'} trend="Inventario total"/>

                        <Metric icon={<MapPin/>} label="EN PATIO" value={summary.yard??'—'} trend="Disponibles en terminal"/>

                        <Metric icon={<Activity/>} label="OPERACIONES ACTIVAS" value={opSummary.active??'—'} trend="Maniobras en ejecución"/>

                        <Metric icon={<Ship/>} label="ESCALAS PROGRAMADAS" value={opSummary.scheduled??'—'} trend="Pendientes de atención"/>

                    </div>
                    {/* ==========================================
    GRÁFICAS DEL DASHBOARD SIGLOP
========================================== */}

<div className="dashboard-charts-grid">

    {/* GRÁFICA 1: ESTADO DEL INVENTARIO */}

    <section className="panel chart-panel">

        <div className="panel-head">

            <div>
                <h3>Estado del inventario</h3>
                <p>Distribución de contenedores por estado</p>
            </div>

            <Boxes size={21} color="#087F79"/>

        </div>

        {inventoryStatusTotal === 0 ? (

            <div className="chart-empty">
                No hay contenedores registrados.
            </div>

        ) : (

            <>
                <div
                    className="chart-stacked-bar"
                    role="img"
                    aria-label="Distribución del inventario por estado"
                >

                    {inventoryStatusData.map(item => (

                        <div
                            key={item.label}
                            title={`${item.label}: ${item.count}`}
                            style={{
                                width: `${item.count / inventoryStatusTotal * 100}%`,
                                backgroundColor: item.color
                            }}
                        />

                    ))}

                </div>

                <div className="chart-legend-list">

                    {inventoryStatusData.map(item => (

                        <div className="chart-legend-item" key={item.label}>

                            <span
                                className="chart-legend-dot"
                                style={{backgroundColor: item.color}}
                            />

                            <span className="chart-legend-label">
                                {item.label}
                            </span>

                            <small>
                                {Math.round(
                                    item.count / inventoryStatusTotal * 100
                                )}%
                            </small>

                            <b>{item.count}</b>

                        </div>

                    ))}

                </div>

                <div className="chart-total">
                    <span>Total de contenedores</span>
                    <strong>{inventoryStatusTotal}</strong>
                </div>

            </>

        )}

    </section>


    {/* GRÁFICA 2: ARRIBOS Y SALIDAS */}

    <section className="panel chart-panel">

        <div className="panel-head">

            <div>
                <h3>Arribos y salidas</h3>
                <p>Comparación de movimientos registrados</p>
            </div>

            <Ship size={21} color="#D6A34D"/>

        </div>

        <div className="movement-chart">

            {arrivalDepartureData.map(item => (

                <div className="movement-chart-row" key={item.label}>

                    <div className="movement-chart-heading">

                        <span>{item.label}</span>

                        <strong>{item.count}</strong>

                    </div>

                    <div className="movement-chart-track">

                        <div
                            className="movement-chart-fill"
                            style={{
                                width: `${item.count / arrivalDepartureMax * 100}%`,
                                backgroundColor: item.color
                            }}
                        />

                    </div>

                </div>

            ))}

        </div>

        <div className="movement-chart-footer">

            <div>
                <small>Total de movimientos</small>
                <strong>
                    {arrivalDepartureData.reduce(
                        (total, item) => total + item.count,
                        0
                    )}
                </strong>
            </div>

            <div>
                <small>Tipo de análisis</small>
                <strong>Portuario</strong>
            </div>

        </div>

    </section>

</div>


{/* GRÁFICA 3: PROGRAMACIÓN DIARIA */}

<section className="panel chart-panel daily-chart-panel">

    <div className="panel-head">

        <div>
            <h3>Programación diaria de operaciones</h3>
            <p>Operaciones registradas según su fecha programada</p>
        </div>

        <Activity size={22} color="#087F79"/>

    </div>

    {scheduledByDay.length === 0 ? (

        <div className="chart-empty">
            No hay operaciones programadas.
        </div>

    ) : (

        <div className="daily-chart">

            {scheduledByDay.map(item => (

                <div className="daily-chart-column" key={item.day}>

                    <strong>{item.count}</strong>

                    <div className="daily-chart-track">

                        <div
                            className="daily-chart-fill"
                            style={{
                                height: `${Math.max(
                                    8,
                                    item.count / scheduledByDayMax * 100
                                )}%`
                            }}
                        />

                    </div>

                    <span>{item.label}</span>

                </div>

            ))}

        </div>

    )}

    <div className="chart-footnote">
        Datos calculados a partir de las fechas de programación almacenadas en Operations Service.
    </div>

</section>

                    <div className="dashboard-grid">

                        <section className="panel wide">

                            <div className="panel-head">

                                <div>
                                    <h3>Actividad operativa</h3>
                                    <p>Programación y seguimiento de maniobras</p>
                                </div>

                                <button className="text-btn" onClick={()=>setPage('operations')}>
                                    Ver todas <ArrowUpRight size={15}/>
                                </button>

                            </div>

                            <div className="operation-list">

                                {ops.slice(0,4).map(o=>(

                                    <div className="operation-row" key={o.id}>

                                        <div className="op-icon">
                                            <Ship size={18}/>
                                        </div>

                                        <div className="op-main">
                                            <b>{o.vessel}</b>
                                            <small>{o.reference} · {o.kind}</small>
                                        </div>

                                        <div className="op-berth">
                                            {o.berth}
                                        </div>

                                        <div className="op-date">
                                            {new Date(o.scheduled_at).toLocaleString('es-MX',{
                                                day:'2-digit',
                                                month:'short',
                                                hour:'2-digit',
                                                minute:'2-digit'
                                            })}
                                        </div>

                                        <Status status={o.status}/>

                                    </div>

                                ))}

                            </div>

                        </section>

                        <section className="panel">

                            <div className="panel-head">

                                <div>
                                    <h3>Estado de servicios</h3>
                                    <p>Infraestructura SIGLOP</p>
                                </div>

                                <span className="health-dot"/>

                            </div>

                            {['auth','inventory','operations'].map(s=>(

                                <div className="service-row" key={s}>

                                    <span className="service-mark">
                                        {s==='auth'?'AU':s==='inventory'?'IN':'OP'}
                                    </span>

                                    <div>
                                        <b>
                                            {s==='auth'?'Identidad y accesos':s==='inventory'?'Inventario portuario':'Operaciones'}
                                        </b>
                                        <small>{s.toUpperCase()} SERVICE</small>
                                    </div>

                                    <span className={'service-state '+(health[s]==='online'?'ok':'bad')}>
                                        {health[s]||'verificando'}
                                    </span>

                                </div>

                            ))}

                        </section>

                    </div>

                    <section className="panel table-panel">

                        <div className="panel-head">

                            <div>
                                <h3>Últimos contenedores</h3>
                                <p>Visibilidad rápida del inventario de terminal</p>
                            </div>

                            <button className="text-btn" onClick={()=>setPage('containers')}>
                                Ir al inventario <ArrowUpRight size={15}/>
                            </button>

                        </div>

                        <ContainerTable
                            rows={containers.slice(0,4)}
                            onStatus={changeStatus}
                            onEdit={openEditContainer}
                            onDelete={deleteContainer}
                            canChangeStatus={canManageContainers}
                            canEdit={canManageContainers}
                            canDelete={isAdmin}
                        />

                    </section>

                </>

            )}

            {page==='containers'&&(

                <section className="panel table-panel">

                    <div className="panel-head">

                        <div>
                            <h3>Inventario de contenedores</h3>
                            <p>{containers.length} registros encontrados</p>
                        </div>

                        <div className="searchbox">
                            <Search size={16}/>
                            <input
                                placeholder="Buscar código, carga o cliente..."
                                value={query}
                                onChange={e=>setQuery(e.target.value)}
                            />
                        </div>

                    </div>

                    <ContainerTable
                        rows={containers}
                        onStatus={changeStatus}
                        onEdit={openEditContainer}
                        onDelete={deleteContainer}
                        canChangeStatus={canManageContainers}
                        canEdit={canManageContainers}
                        canDelete={isAdmin}
                    />

                </section>

            )}

            {page==='operations'&&(

                <section className="panel table-panel">

                    <div className="panel-head">

                        <div>
                            <h3>Programación de operaciones</h3>
                            <p>Escalas, carga, descarga y maniobras</p>
                        </div>

                        <span className="count-pill">
                            {ops.length} operaciones
                        </span>

                    </div>

                    <div className="table-wrap">

                        <table>

                            <thead>
                                <tr>
                                    <th>REFERENCIA</th>
                                    <th>TIPO</th>
                                    <th>BUQUE</th>
                                    <th>MUELLE</th>
                                    <th>PROGRAMACIÓN</th>
                                    <th>FECHA Y HORA DE REGISTRO</th>
                                    <th>RESPONSABLE</th>
                                    <th>CONTENEDOR</th>
                                    <th>ESTADO</th>
                                    {canManageOperations && <th>ACCIONES</th>}
                                </tr>
                            </thead>

                            <tbody>

                                {ops.map(o=>(

                                    <tr key={o.id}>
                                        <td><b>{o.reference}</b></td>
                                        <td>{o.kind}</td>
                                        <td>{o.vessel}</td>
                                        <td>{o.berth}</td>
                                        <td>{new Date(o.scheduled_at).toLocaleString('es-MX')}</td>
                                        <td style={{whiteSpace:'nowrap'}}>{formatRecordDateTime(o.created_at)}</td>
                                        <td>{o.responsible}</td>
                                        <td>{o.container_code||'—'}</td>
                                        <td><Status status={o.status}/></td>
                                        {canManageOperations && (
                                        <td>
                                            <div style={{display:'flex',alignItems:'center',gap:'7px',whiteSpace:'nowrap'}}>
                                                <button
                                                    type="button"
                                                    title="Editar operación"
                                                    aria-label={`Editar operación ${o.reference}`}
                                                    onClick={()=>openEditOperation(o)}
                                                    style={{
                                                        border:'1px solid #cbddea',
                                                        background:'#f4f9fd',
                                                        color:'#2563a6',
                                                        borderRadius:'6px',
                                                        padding:'7px',
                                                        minWidth:'34px',
                                                        minHeight:'34px',
                                                        display:'flex',
                                                        alignItems:'center',
                                                        justifyContent:'center',
                                                        cursor:'pointer'
                                                    }}
                                                >
                                                    <Pencil size={15}/>
                                                </button>
                                                {isAdmin && <button
                                                    type="button"
                                                    title="Eliminar operación"
                                                    aria-label={`Eliminar operación ${o.reference}`}
                                                    onClick={()=>deleteOperation(o)}
                                                    style={{
                                                        border:'1px solid #f1caca',
                                                        background:'#fff5f5',
                                                        color:'#dc2626',
                                                        borderRadius:'6px',
                                                        padding:'7px',
                                                        minWidth:'34px',
                                                        minHeight:'34px',
                                                        display:'flex',
                                                        alignItems:'center',
                                                        justifyContent:'center',
                                                        cursor:'pointer'
                                                    }}
                                                >
                                                    <Trash2 size={15}/>
                                                </button>}
                                            </div>
                                        </td>
                                        )}
                                    </tr>

                                ))}

                            </tbody>

                        </table>

                    </div>

                </section>

            )}

            {page==='history' && canViewHistory && (
                <>
                    <div className="metrics" style={{marginBottom:'18px'}}>
                        <Metric icon={<History/>} label="EVENTOS REGISTRADOS" value={historyRows.length} trend="Registros consultados"/>
                        <Metric icon={<Plus/>} label="OPERACIONES CREADAS" value={createdHistoryCount} trend="Altas en el historial"/>
                        <Metric icon={<Pencil/>} label="MODIFICACIONES" value={updatedHistoryCount} trend="Cambios registrados"/>
                        <Metric icon={<Trash2/>} label="ELIMINACIONES" value={deletedHistoryCount} trend="Bajas conservadas"/>
                    </div>

                    <section className="panel table-panel">
                        <div className="panel-head" style={{flexWrap:'wrap',gap:'14px'}}>
                            <div>
                                <h3>Registro de auditoría</h3>
                                <p>Historial cronológico de creación, modificación y eliminación de operaciones.</p>
                            </div>
                            <span className="count-pill">{filteredHistoryRows.length} eventos</span>
                        </div>

                        <div style={{display:'flex',alignItems:'center',gap:'12px',flexWrap:'wrap',padding:'0 18px 18px'}}>
                            <label className="searchbox" style={{minWidth:'230px',flex:'1 1 280px'}}>
                                <Search size={16}/>
                                <input
                                    aria-label="Buscar por referencia"
                                    placeholder="Buscar por referencia..."
                                    value={historyReference}
                                    onChange={event=>setHistoryReference(event.target.value)}
                                />
                            </label>
                            <select
                                aria-label="Filtrar por acción"
                                value={historyActionFilter}
                                onChange={event=>setHistoryActionFilter(event.target.value)}
                                style={{minWidth:'190px',padding:'11px 13px',border:'1px solid #d9e4eb',borderRadius:'8px',background:'#fff',color:'#16445a',fontSize:'13px'}}
                            >
                                <option value="Todas">Todas las acciones</option>
                                <option value="CREADA">Creación</option>
                                <option value="ACTUALIZADA">Modificación</option>
                                <option value="ELIMINADA">Eliminación</option>
                            </select>
                            {(historyReference || historyActionFilter!=='Todas') && (
                                <button
                                    type="button"
                                    className="secondary"
                                    onClick={()=>{setHistoryReference('');setHistoryActionFilter('Todas')}}
                                >
                                    Limpiar filtros
                                </button>
                            )}
                        </div>

                        {historyError && (
                            <div className="no-data" style={{margin:'0 18px 18px',color:'#b42318'}}>
                                {historyError}
                            </div>
                        )}

                        {historyLoading ? (
                            <div className="no-data">Cargando historial de operaciones...</div>
                        ) : (
                            <div className="table-wrap">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>FECHA Y HORA</th>
                                            <th>REFERENCIA</th>
                                            <th>ACCIÓN</th>
                                            <th>CAMPO</th>
                                            <th>VALOR ANTERIOR</th>
                                            <th>VALOR NUEVO</th>
                                            <th>USUARIO</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredHistoryRows.map(item=>{
                                            const actionStyle=item.action==='CREADA'
                                                ?{background:'#e5f4ef',color:'#167653'}
                                                :item.action==='ELIMINADA'
                                                    ?{background:'#fff0ef',color:'#b42318'}
                                                    :{background:'#eaf2fb',color:'#2563a6'};
                                            const oldValue=formatHistoryValue(item.old_value);
                                            const newValue=formatHistoryValue(item.new_value);
                                            return (
                                                <tr key={item.id}>
                                                    <td style={{whiteSpace:'nowrap'}}>{formatHistoryDate(item.created_at)}</td>
                                                    <td><b>{item.reference}</b></td>
                                                    <td>
                                                        <span style={{display:'inline-flex',alignItems:'center',padding:'5px 9px',borderRadius:'6px',fontSize:'11px',fontWeight:700,letterSpacing:'.2px',...actionStyle}}>
                                                            {item.action}
                                                        </span>
                                                    </td>
                                                    <td>{item.field_changed==='registro'?'Registro':item.field_changed}</td>
                                                    <td style={{minWidth:'150px',maxWidth:'230px'}}>
                                                        {item.old_value===null || item.old_value==='' ? '—' : (
                                                            <details>
                                                                <summary style={{cursor:'pointer',color:'#2563a6',fontWeight:600}}>Ver contenido</summary>
                                                                <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxWidth:'300px',maxHeight:'220px',overflow:'auto',padding:'9px',margin:'7px 0',borderRadius:'6px',background:'#f3f7fa',fontSize:'11px',color:'#334e5c'}}>{oldValue}</pre>
                                                            </details>
                                                        )}
                                                    </td>
                                                    <td style={{minWidth:'150px',maxWidth:'230px'}}>
                                                        {item.new_value===null || item.new_value==='' ? '—' : (
                                                            <details>
                                                                <summary style={{cursor:'pointer',color:'#087f79',fontWeight:600}}>Ver contenido</summary>
                                                                <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxWidth:'300px',maxHeight:'220px',overflow:'auto',padding:'9px',margin:'7px 0',borderRadius:'6px',background:'#f3f7fa',fontSize:'11px',color:'#334e5c'}}>{newValue}</pre>
                                                            </details>
                                                        )}
                                                    </td>
                                                    <td>{item.performed_by}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                                {!filteredHistoryRows.length && (
                                    <div className="no-data">
                                        {historyRows.length?'No hay eventos que coincidan con los filtros.':'Todavía no hay eventos registrados.'}
                                    </div>
                                )}
                            </div>
                        )}
                    </section>
                </>
            )}

            {page==='vessels'&&(

                <>

                    <div className="metrics" style={{marginBottom:'18px'}}>
                        <Metric icon={<Ship/>} label="BUQUES REGISTRADOS" value={vesselCount} trend="Buques con operaciones"/>
                        <Metric icon={<ArrowDownRight/>} label="ARRIBOS" value={arrivalCount} trend="Operaciones de llegada"/>
                        <Metric icon={<ArrowUpRight/>} label="SALIDAS" value={departureCount} trend="Operaciones de salida"/>
                        <Metric icon={<Activity/>} label="OPERACIONES EN EJECUCIÓN" value={vesselActiveCount} trend="Maniobras activas"/>
                    </div>

                    <section className="panel table-panel">

                        <div className="panel-head" style={{flexWrap:'wrap',gap:'12px'}}>
                            <div>
                                <h3>Escalas y programación de buques</h3>
                                <p>Consulta de arribos, salidas y maniobras vinculadas a buques registrados en Operaciones.</p>
                            </div>
                            <span className="count-pill">{filteredVesselOperations.length} registros</span>
                        </div>

                        <div style={{display:'flex',gap:'10px',alignItems:'center',flexWrap:'wrap',margin:'12px 0 18px'}}>
                            <div className="searchbox" style={{minWidth:'220px',flex:'1 1 240px'}}>
                                <Search size={16}/>
                                <input
                                    placeholder="Buscar por buque o referencia..."
                                    value={vesselSearch}
                                    onChange={e=>setVesselSearch(e.target.value)}
                                />
                            </div>
                            <select
                                className="mini-select"
                                aria-label="Filtrar por tipo de movimiento"
                                value={vesselKindFilter}
                                onChange={e=>setVesselKindFilter(e.target.value)}
                                style={{minWidth:'150px',height:'38px'}}
                            >
                                <option value="Todas">Todos los movimientos</option>
                                <option value="Arribo">Arribos</option>
                                <option value="Salida">Salidas</option>
                                <option value="Entrada">Entradas</option>
                                <option value="Descarga">Descargas</option>
                                <option value="Carga">Cargas</option>
                                <option value="Traslado">Traslados</option>
                                <option value="Liberación aduanera">Liberación aduanera</option>
                            </select>
                            <select
                                className="mini-select"
                                aria-label="Filtrar por estado"
                                value={vesselStatusFilter}
                                onChange={e=>setVesselStatusFilter(e.target.value)}
                                style={{minWidth:'145px',height:'38px'}}
                            >
                                <option value="Todas">Todos los estados</option>
                                <option>Programada</option>
                                <option>En ejecución</option>
                                <option>Finalizada</option>
                            </select>
                            <input
                                type="date"
                                aria-label="Filtrar por fecha"
                                value={vesselDateFilter}
                                onChange={e=>setVesselDateFilter(e.target.value)}
                                style={{height:'38px',padding:'0 10px',border:'1px solid #dce5ec',borderRadius:'7px',color:'#29445a',background:'#fff'}}
                            />
                            <button
                                type="button"
                                className="secondary"
                                onClick={()=>{setVesselSearch('');setVesselStatusFilter('Todas');setVesselKindFilter('Todas');setVesselDateFilter('')}}
                            >
                                Limpiar filtros
                            </button>
                        </div>

                        <div className="table-wrap">
                            <table>
                                <thead>
                                    <tr>
                                        <th>REFERENCIA</th>
                                        <th>BUQUE</th>
                                        <th>MOVIMIENTO</th>
                                        <th>PROGRAMACIÓN</th>
                                        <th>REGISTRO</th>
                                        <th>MUELLE</th>
                                        <th>RESPONSABLE</th>
                                        <th>CONTENEDOR</th>
                                        <th>ESTADO</th>
                                        {canManageOperations && <th>ACCIONES</th>}
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredVesselOperations.map(o=>(
                                        <tr key={o.id}>
                                            <td><b>{o.reference}</b></td>
                                            <td>{o.vessel}</td>
                                            <td>{o.kind}</td>
                                            <td>{new Date(o.scheduled_at).toLocaleString('es-MX',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}</td>
                                            <td style={{whiteSpace:'nowrap'}}>{formatRecordDateTime(o.created_at)}</td>
                                            <td>{o.berth}</td>
                                            <td>{o.responsible}</td>
                                            <td>{o.container_code||'—'}</td>
                                            <td><Status status={o.status}/></td>
                                            {canManageOperations && (
                                            <td>
                                                <div style={{display:'flex',alignItems:'center',gap:'7px',whiteSpace:'nowrap'}}>
                                                    <button
                                                        type="button"
                                                        title="Editar escala / operación"
                                                        aria-label={`Editar escala ${o.reference}`}
                                                        onClick={()=>openEditOperation(o)}
                                                        style={{border:'1px solid #cbddea',background:'#f4f9fd',color:'#2563a6',borderRadius:'6px',padding:'7px',minWidth:'34px',minHeight:'34px',display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer'}}
                                                    >
                                                        <Pencil size={15}/>
                                                    </button>
                                                    {isAdmin && <button
                                                        type="button"
                                                        title="Eliminar escala / operación"
                                                        aria-label={`Eliminar escala ${o.reference}`}
                                                        onClick={()=>deleteOperation(o)}
                                                        style={{border:'1px solid #f1caca',background:'#fff5f5',color:'#dc2626',borderRadius:'6px',padding:'7px',minWidth:'34px',minHeight:'34px',display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer'}}
                                                    >
                                                        <Trash2 size={15}/>
                                                    </button>}
                                                </div>
                                            </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {!filteredVesselOperations.length&& (
                                <div className="no-data">No hay escalas u operaciones de buques que coincidan con los filtros.</div>
                            )}
                        </div>

                        <p style={{fontSize:'12px',color:'#718096',marginTop:'14px'}}>
                            Esta vista utiliza los registros de Operations Service; no duplica escalas en una tabla independiente. Para registrar una llegada, utiliza «Nueva escala».
                        </p>

                    </section>

                </>

            )}

            {page==='users' && isAdmin && (

                <>
                    <div className="metrics">
                        <Metric icon={<Users/>} label="USUARIOS REGISTRADOS" value={adminUsers.length} trend="Cuentas del sistema"/>
                        <Metric icon={<CheckCircle2/>} label="CUENTAS ACTIVAS" value={activeAdminUsers} trend="Usuarios habilitados"/>
                        <Metric icon={<AlertCircle/>} label="CUENTAS INACTIVAS" value={inactiveAdminUsers} trend="Usuarios deshabilitados"/>
                    </div>

                    <section className="panel table-panel">
                        <div className="panel-head">
                            <div>
                                <h3>Directorio de personal</h3>
                                <p>{filteredAdminUsers.length} de {adminUsers.length} usuarios</p>
                            </div>
                            <div style={{display:'flex',alignItems:'center',gap:'10px',flexWrap:'wrap'}}>
                                <div className="searchbox">
                                    <Search size={16}/>
                                    <input
                                        placeholder="Buscar usuario, nombre o correo..."
                                        value={userSearch}
                                        onChange={e=>setUserSearch(e.target.value)}
                                    />
                                </div>
                                <select
                                    className="mini-select"
                                    value={userStatusFilter}
                                    onChange={e=>setUserStatusFilter(e.target.value)}
                                    aria-label="Filtrar usuarios por estado"
                                >
                                    <option>Todos</option>
                                    <option>Activos</option>
                                    <option>Inactivos</option>
                                </select>
                                <button className="secondary" type="button" onClick={loadUsers} disabled={usersLoading}>
                                    <RefreshCw size={14}/> Actualizar
                                </button>
                            </div>
                        </div>

                        {usersError && (
                            <div className="error" style={{margin:'14px 0'}}>
                                {usersError}
                            </div>
                        )}

                        {usersLoading ? (
                            <div className="no-data">Cargando usuarios y roles...</div>
                        ) : (
                            <div className="table-wrap">
                                <table>
                                    <thead>
                                        <tr>
                                            <th>USUARIO</th>
                                            <th>CORREO ELECTRÓNICO</th>
                                            <th>ROL</th>
                                            <th>FECHA Y HORA DE REGISTRO</th>
                                            <th>ESTADO</th>
                                            <th>ACCIONES</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredAdminUsers.map(item=>(
                                            <tr key={item.id}>
                                                <td>
                                                    <b>{item.username}</b>
                                                    <small className="subcell">{item.full_name}</small>
                                                </td>
                                                <td>{item.email}</td>
                                                <td>{getRoleName(item.role_id)}</td>
                                                <td style={{whiteSpace:'nowrap'}}>{formatRecordDateTime(item.created_at)}</td>
                                                <td>
                                                    <span style={{display:'inline-flex',alignItems:'center',gap:'6px',padding:'5px 9px',borderRadius:'6px',fontSize:'12px',fontWeight:600,background:item.is_active?'#e8f6ef':'#fff1f0',color:item.is_active?'#16845b':'#c2413b'}}>
                                                        <i style={{width:'6px',height:'6px',borderRadius:'50%',background:'currentColor'}}/>
                                                        {item.is_active?'Activo':'Inactivo'}
                                                    </span>
                                                </td>
                                                <td>
                                                    <div style={{display:'flex',alignItems:'center',gap:'7px',whiteSpace:'nowrap'}}>
                                                        <button
                                                            type="button"
                                                            title="Editar usuario"
                                                            aria-label={`Editar usuario ${item.username}`}
                                                            onClick={()=>openEditUser(item)}
                                                            style={{border:'1px solid #cbddea',background:'#f4f9fd',color:'#2563a6',borderRadius:'6px',padding:'7px',minWidth:'34px',minHeight:'34px',display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer'}}
                                                        >
                                                            <Pencil size={15}/>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            title={item.is_active?'Desactivar usuario':'Activar usuario'}
                                                            aria-label={`${item.is_active?'Desactivar':'Activar'} usuario ${item.username}`}
                                                            onClick={()=>toggleUserActive(item)}
                                                            disabled={item.username===user?.username}
                                                            style={{border:'1px solid '+(item.is_active?'#f1caca':'#bfe7d2'),background:item.is_active?'#fff5f5':'#effaf4',color:item.is_active?'#dc2626':'#16845b',borderRadius:'6px',padding:'7px',minWidth:'34px',minHeight:'34px',display:'flex',alignItems:'center',justifyContent:'center',cursor:item.username===user?.username?'not-allowed':'pointer',opacity:item.username===user?.username?0.45:1}}
                                                        >
                                                            {item.is_active?<AlertCircle size={15}/>:<CheckCircle2 size={15}/>}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                {!filteredAdminUsers.length && (
                                    <div className="no-data">No hay usuarios que coincidan con los filtros.</div>
                                )}
                            </div>
                        )}

                        <p style={{fontSize:'12px',color:'#718096',marginTop:'14px'}}>
                            La administración de usuarios requiere una sesión con rol Administrador. Las cuentas se desactivan en lugar de eliminarse para conservar la trazabilidad.
                        </p>
                    </section>
                </>

            )}

            <div className="footer">
                <span>© 2026 SIGLOP · Sistema Integral de Gestión de Logística Portuaria</span>
                <span>© SuperNeo2026</span>
                <span>TERMINAL PRINCIPAL · <b>PLATAFORMA OPERATIVA</b></span>
            </div>

        </div>

    </main>

    {modal&&(

        <div className="modal-backdrop">

            <form className="modal" onSubmit={createContainer}>

                <div className="modal-head">

                    <div>
                        <div className="eyebrow">INVENTARIO PORTUARIO</div>
                        <h2>Registrar contenedor</h2>
                    </div>

                    <button
                        type="button"
                        className="icon-btn"
                        onClick={()=>setModal(false)}
                    >
                        <X/>
                    </button>

                </div>

                <div className="form-grid">

                    <label>
                        Código de contenedor
                        <input name="code" placeholder="ABCD-123456-7" required/>
                    </label>

                    <label>
                        Tipo
                        <select name="type">
                            <option>20 pies</option>
                            <option>40 pies</option>
                            <option>40 pies HC</option>
                            <option>Refrigerado</option>
                            <option>Open Top</option>
                        </select>
                    </label>

                    <label className="span-two">
                        Descripción de carga
                        <input name="cargo" placeholder="Tipo de mercancía" required/>
                    </label>

                    <label>
                        Cliente
                        <input name="client" placeholder="Empresa / consignatario"/>
                    </label>

                    <label>
                        Peso (toneladas)
                        <input name="weight_tons" type="number" step="0.1" min="0" defaultValue="0"/>
                    </label>

                    <label>
                        Ubicación
                        <input name="location" defaultValue="Patio A"/>
                    </label>

                    <label>
                        Estado
                        <select name="status">
                            <option>En patio</option>
                            <option>En inspección</option>
                            <option>Programado para salida</option>
                            <option>Despachado</option>
                        </select>
                    </label>

                </div>

                <div className="modal-actions">

                    <button
                        type="button"
                        className="secondary"
                        onClick={()=>setModal(false)}
                    >
                        Cancelar
                    </button>

                    <button className="primary" type="submit">
                        Guardar contenedor
                    </button>

                </div>

            </form>

        </div>

    )}

    {containerEditModal && editingContainer && (

        <div className="modal-backdrop">

            <form
                className="modal"
                onSubmit={updateContainer}
                style={{maxHeight:'90vh',overflowY:'auto'}}
            >

                <div className="modal-head">
                    <div>
                        <div className="eyebrow">INVENTARIO PORTUARIO</div>
                        <h2>Editar contenedor</h2>
                    </div>
                    <button
                        type="button"
                        className="icon-btn"
                        onClick={()=>{setContainerEditModal(false);setEditingContainer(null)}}
                        aria-label="Cerrar edición de contenedor"
                        disabled={savingContainerEdit}
                    >
                        <X/>
                    </button>
                </div>

                <div className="form-grid">

                    <label>
                        Código de contenedor
                        <input value={editingContainer.code} readOnly disabled />
                    </label>

                    <label>
                        Tipo
                        <select name="type" defaultValue={editingContainer.type} required>
                            <option>20 pies</option>
                            <option>40 pies</option>
                            <option>40 pies HC</option>
                            <option>Refrigerado</option>
                            <option>Open Top</option>
                        </select>
                    </label>

                    <label className="span-two">
                        Descripción de carga
                        <input
                            name="cargo"
                            defaultValue={editingContainer.cargo}
                            maxLength={140}
                            required
                        />
                    </label>

                    <label>
                        Cliente
                        <input
                            name="client"
                            defaultValue={editingContainer.client}
                            maxLength={120}
                        />
                    </label>

                    <label>
                        Peso (toneladas)
                        <input
                            name="weight_tons"
                            type="number"
                            step="0.1"
                            min="0"
                            defaultValue={editingContainer.weight_tons}
                            required
                        />
                    </label>

                    <label>
                        Ubicación
                        <input
                            name="location"
                            defaultValue={editingContainer.location}
                            maxLength={100}
                            required
                        />
                    </label>

                    <label>
                        Estado
                        <select name="status" defaultValue={editingContainer.status} required>
                            <option>En patio</option>
                            <option>En operación</option>
                            <option>En inspección</option>
                            <option>Programado para salida</option>
                            <option>Despachado</option>
                        </select>
                    </label>

                </div>

                <p style={{fontSize:'12px',color:'#718096',marginTop:'12px'}}>
                    El código del contenedor se conserva como identificador. Puedes modificar la carga, el tipo, el cliente, el peso, la ubicación y el estado.
                </p>

                <div className="modal-actions">
                    <button
                        type="button"
                        className="secondary"
                        onClick={()=>{setContainerEditModal(false);setEditingContainer(null)}}
                        disabled={savingContainerEdit}
                    >
                        Cancelar
                    </button>
                    <button className="primary" type="submit" disabled={savingContainerEdit}>
                        {savingContainerEdit?'Guardando...':'Guardar cambios'}
                    </button>
                </div>

            </form>

        </div>

    )}

    {operationModal&&(

<div className="modal-backdrop">

    <form className="modal" onSubmit={createOperation} style={{maxHeight:'90vh',overflowY:'auto'}}>

        <div className="modal-head">

            <div>
                <div className="eyebrow">GESTIÓN PORTUARIA</div>
                <h2>{operationModalContext==='scale'?'Registrar escala marítima':'Registrar operación'}</h2>
            </div>

            <button
                type="button"
                className="icon-btn"
                onClick={()=>setOperationModal(false)}
                aria-label="Cerrar formulario"
            >
                <X/>
            </button>

        </div>

        <div className="form-grid">

            <label>
                Referencia
                <input
                    name="reference"
                    placeholder="OP-2026-004"
                    maxLength={32}
                    required
                />
            </label>

            <label>
                Tipo de operación
                <select name="kind" defaultValue={operationDefaultKind} required>
                    <option>Arribo</option>
                    <option>Entrada</option>
                    <option>Descarga</option>
                    <option>Carga</option>
                    <option>Traslado</option>
                    <option>Liberación aduanera</option>
                    <option>Salida</option>
                </select>
            </label>

            <label>
                Buque
                <input name="vessel" placeholder="Nombre del buque" maxLength={120} required/>
            </label>

            <label>
                Muelle
                <input name="berth" placeholder="Muelle 1" maxLength={60} required/>
            </label>

            <label>
                Fecha y hora
                <input
                    name="scheduled_at"
                    type="datetime-local"
                    defaultValue={new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)}
                    required
                />
            </label>

            <label>
                Estado inicial
                <select name="status" defaultValue="Programada" required>
                    <option>Programada</option>
                    <option>En ejecución</option>
                </select>
            </label>

            <label>
                Responsable
                <input name="responsible" placeholder="Nombre del responsable" maxLength={120} required/>
            </label>

            <label>
                Contenedor asociado
                <select name="container_code" defaultValue="">
                    <option value="">Sin asociar contenedor</option>
                    {operationContainers.map(container=>{
                        const unavailable=['Despachado','En operación'].includes(container.status);
                        return (
                            <option
                                key={container.id}
                                value={container.code}
                                disabled={unavailable}
                            >
                                {container.code} · {container.cargo} ({container.status})
                                {unavailable?' · No disponible':''}
                            </option>
                        );
                    })}
                </select>
            </label>

            <label className="span-two">
                Notas
                <textarea
                    name="notes"
                    rows={3}
                    placeholder="Detalles adicionales de la operación"
                    style={{width:'100%',boxSizing:'border-box',resize:'vertical',minHeight:'76px'}}
                />
            </label>

        </div>

        <p style={{fontSize:'12px',color:'#718096',marginTop:'12px'}}>
            Al asociar un contenedor, el microservicio de Operaciones validará su disponibilidad y aplicará el flujo correspondiente al tipo de maniobra.
        </p>

        <div className="modal-actions">

            <button
                type="button"
                className="secondary"
                onClick={()=>setOperationModal(false)}
                disabled={savingOperation}
            >
                Cancelar
            </button>

            <button className="primary" type="submit" disabled={savingOperation}>
                {savingOperation?'Guardando...':'Guardar operación'}
            </button>

        </div>

    </form>

</div>

    )}

    {operationEditModal && editingOperation && (

        <div className="modal-backdrop">

            <form className="modal" onSubmit={updateOperation} style={{maxHeight:'90vh',overflowY:'auto'}}>

                <div className="modal-head">
                    <div>
                        <div className="eyebrow">GESTIÓN PORTUARIA</div>
                        <h2>Editar operación</h2>
                    </div>
                    <button
                        type="button"
                        className="icon-btn"
                        onClick={()=>{setOperationEditModal(false);setEditingOperation(null)}}
                        aria-label="Cerrar edición"
                        disabled={savingOperationEdit}
                    >
                        <X/>
                    </button>
                </div>

                <div className="form-grid">

                    <label>
                        Referencia
                        <input value={editingOperation.reference} readOnly disabled/>
                    </label>

                    <label>
                        Tipo de operación
                        <input value={editingOperation.kind} readOnly disabled/>
                    </label>

                    <label>
                        Buque
                        <input value={editingOperation.vessel} readOnly disabled/>
                    </label>

                    <label>
                        Contenedor asociado
                        <input value={editingOperation.container_code||'Sin contenedor asociado'} readOnly disabled/>
                    </label>

                    <label>
                        Muelle
                        <input
                            name="berth"
                            defaultValue={editingOperation.berth}
                            maxLength={60}
                            required
                        />
                    </label>

                    <label>
                        Fecha y hora
                        <input
                            name="scheduled_at"
                            type="datetime-local"
                            defaultValue={(editingOperation.scheduled_at||'').slice(0,16)}
                            required
                        />
                    </label>

                    <label>
                        Estado
                        <select name="status" defaultValue={editingOperation.status} required>
                            <option>Programada</option>
                            <option>En ejecución</option>
                            <option>Finalizada</option>
                        </select>
                    </label>

                    <label>
                        Responsable
                        <input
                            name="responsible"
                            defaultValue={editingOperation.responsible}
                            maxLength={120}
                            required
                        />
                    </label>

                    <label className="span-two">
                        Notas
                        <textarea
                            name="notes"
                            rows={3}
                            defaultValue={editingOperation.notes||''}
                            style={{width:'100%',boxSizing:'border-box',resize:'vertical',minHeight:'76px'}}
                        />
                    </label>

                </div>

                <p style={{fontSize:'12px',color:'#718096',marginTop:'12px'}}>
                    La referencia, el tipo, el buque y el contenedor asociado se muestran como datos de consulta. Puedes modificar el estado, el muelle, la programación, el responsable y las notas.
                </p>

                <div className="modal-actions">
                    <button
                        type="button"
                        className="secondary"
                        onClick={()=>{setOperationEditModal(false);setEditingOperation(null)}}
                        disabled={savingOperationEdit}
                    >
                        Cancelar
                    </button>
                    <button className="primary" type="submit" disabled={savingOperationEdit}>
                        {savingOperationEdit?'Guardando...':'Guardar cambios'}
                    </button>
                </div>

            </form>

        </div>

    )}

    {userModal && (
        <div className="modal-backdrop">
            <form className="modal" onSubmit={saveUser} style={{maxWidth:'680px',width:'min(680px, calc(100vw - 32px))'}}>
                <div className="modal-head">
                    <div>
                        <div className="eyebrow">IDENTIDAD Y ACCESOS</div>
                        <h2>{editingUser?'Editar usuario':'Registrar usuario'}</h2>
                    </div>
                    <button type="button" className="icon-btn" onClick={()=>{setUserModal(false);setEditingUser(null)}} disabled={savingUser}>
                        <X/>
                    </button>
                </div>

                <div className="form-grid">
                    {!editingUser && (
                        <label>
                            Nombre de usuario
                            <input name="username" minLength={3} maxLength={50} placeholder="usuario" required/>
                        </label>
                    )}

                    <label>
                        Nombre completo
                        <input name="full_name" minLength={2} maxLength={120} defaultValue={editingUser?.full_name||''} placeholder="Nombre y apellidos" required/>
                    </label>

                    <label>
                        Correo electrónico
                        <input name="email" type="email" maxLength={120} defaultValue={editingUser?.email||''} placeholder="usuario@siglop.local" required/>
                    </label>

                    {!editingUser && (
                        <label>
                            Contraseña inicial
                            <input name="password" type="password" minLength={8} maxLength={72} autoComplete="new-password" placeholder="Mínimo 8 caracteres" required/>
                        </label>
                    )}

                    <label>
                        Rol
                        <select name="role_id" defaultValue={editingUser?.role_id??(adminRoles[0]?.id??'')} required disabled={Boolean(editingUser && editingUser.username===user?.username)}>
                            {adminRoles.map(role=>(
                                <option key={role.id} value={role.id}>{role.name}</option>
                            ))}
                        </select>
                    </label>

                    {editingUser && (
                        <label>
                            Estado de la cuenta
                            <select name="is_active" defaultValue={String(editingUser.is_active)} disabled={editingUser.username===user?.username}>
                                <option value="true">Activo</option>
                                <option value="false">Inactivo</option>
                            </select>
                        </label>
                    )}
                </div>

                <p style={{fontSize:'12px',color:'#718096',marginTop:'12px'}}>
                    {editingUser
                        ? 'Puedes actualizar el nombre, correo, rol y estado. El nombre de usuario y la contraseña no se modifican desde este formulario.'
                        : 'La contraseña se almacena mediante hash en Auth Service. Selecciona uno de los roles registrados en SIGLOP.'}
                </p>

                <div className="modal-actions">
                    <button type="button" className="secondary" onClick={()=>{setUserModal(false);setEditingUser(null)}} disabled={savingUser}>Cancelar</button>
                    <button className="primary" type="submit" disabled={savingUser || adminRoles.length===0}>
                        {savingUser?'Guardando...':editingUser?'Guardar cambios':'Registrar usuario'}
                    </button>
                </div>
            </form>
        </div>
    )}

    {profileModal && (
        <div
            className="modal-backdrop"
            onMouseDown={(event)=>{if(event.target===event.currentTarget) setProfileModal(false)}}
        >
            <section
                className="modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="profile-modal-title"
                style={{maxWidth:'560px',width:'min(560px, calc(100vw - 32px))'}}
            >
                <div className="modal-head">
                    <div>
                        <div className="eyebrow">CUENTA SIGLOP</div>
                        <h2 id="profile-modal-title">Mi perfil</h2>
                    </div>
                    <button
                        type="button"
                        className="icon-btn"
                        onClick={()=>setProfileModal(false)}
                        aria-label="Cerrar perfil"
                    >
                        <X/>
                    </button>
                </div>

                <div className="form-grid">
                    <label>
                        Nombre completo
                        <input value={user?.name||'—'} readOnly/>
                    </label>
                    <label>
                        Nombre de usuario
                        <input value={user?.username||'—'} readOnly/>
                    </label>
                    <label>
                        Correo electrónico
                        <input value={user?.email||'No disponible'} readOnly/>
                    </label>
                    <label>
                        Rol asignado
                        <input value={user?.role||'No disponible'} readOnly/>
                    </label>
                    <label>
                        Estado de la cuenta
                        <input value={user?.is_active===false?'Inactiva':'Activa'} readOnly/>
                    </label>
                </div>

                <p style={{fontSize:'12px',color:'#718096',marginTop:'12px'}}>
                    Esta información proviene del servicio de autenticación. Para cambiar datos de acceso, contacta al administrador del sistema.
                </p>

                <div className="modal-actions">
                    <button
                        type="button"
                        className="secondary"
                        onClick={()=>setProfileModal(false)}
                    >
                        Cerrar
                    </button>
                    <button
                        type="button"
                        className="primary"
                        onClick={logout}
                    >
                        <LogOut size={15}/> Cerrar sesión
                    </button>
                </div>
            </section>
        </div>
    )}

    {notice&&(

        <div className="toast" onClick={()=>setNotice('')}>
            <AlertCircle size={17}/>
            {notice}
            <X size={15}/>
        </div>

    )}

</div>

);

}

function Metric({icon,label,value,trend}:any){

    return(

        <div className="metric-card">

            <div className="metric-top">
                <span className="metric-icon">{icon}</span>
                <span className="metric-arrow"><ArrowUpRight size={15}/></span>
            </div>

            <div className="metric-value">{value}</div>
            <div className="metric-label">{label}</div>
            <div className="metric-trend">{trend}</div>

        </div>

    );

}

function Status({status}:any){

    const cls=
        status==='En ejecución'
            ?'progress'
            :status==='Finalizada'||status==='Despachado'
                ?'done'
                :status==='En inspección'
                    ?'warning'
                    :'planned';

    return(
        <span className={'status '+cls}>
            <i/>{status}
        </span>
    );

}

function ContainerTable({rows,onStatus,onEdit,onDelete,canChangeStatus,canEdit,canDelete}:any){

    return(

        <div className="table-wrap">

            <table>

                <thead>
                    <tr>
                        <th>CONTENEDOR</th>
                        <th>DESCRIPCIÓN DE CARGA</th>
                        <th>TIPO</th>
                        <th>UBICACIÓN</th>
                        <th>PESO</th>
                        <th>FECHA Y HORA DE REGISTRO</th>
                        <th>ESTADO</th>
                        {(canChangeStatus || canEdit || canDelete) && <th style={{ minWidth: canDelete ? "232px" : "180px" }}>ACCIÓN</th>}
                    </tr>
                </thead>

                <tbody>

                    {rows.map((r:Container)=>(

                        <tr key={r.id}>

                            <td>
                                <b className="code">{r.code}</b>
                                <small className="subcell">{r.client}</small>
                            </td>

                            <td>{r.cargo}</td>
                            <td>{r.type}</td>

                            <td>
                                <MapPin size={13} className="inline-icon"/>
                                {r.location}
                            </td>

                            <td>{Number(r.weight_tons).toFixed(1)} t</td>

                            <td style={{whiteSpace:'nowrap'}}>{formatRecordDateTime(r.created_at)}</td>

                            <td>
                                <Status status={r.status}/>
                            </td>

                            {(canChangeStatus || canEdit || canDelete) && (
                            <td style={{ minWidth: canDelete ? "232px" : "180px" }}>

                                <div style={{
                                    display:'flex',
                                    alignItems:'center',
                                    gap:'8px',
                                    flexWrap:'nowrap',
                                    whiteSpace:'nowrap',
                                    minWidth:'220px'
                                }}>

                                    {canChangeStatus && <select
                                        className="mini-select"
                                        style={{ width:'136px', minWidth:'136px', flex:'0 0 136px' }}
                                        value={r.status}
                                        onChange={e=>onStatus(r,e.target.value)}
                                    >
                                        <option>En patio</option>
                                        <option>En operación</option>
                                        <option>En inspección</option>
                                        <option>Programado para salida</option>
                                        <option>Despachado</option>
                                    </select>}

                                    {canEdit && <button
                                        type="button"
                                        title="Editar contenedor"
                                        aria-label={`Editar contenedor ${r.code}`}
                                        onClick={()=>onEdit(r)}
                                        style={{
                                            border:'1px solid #bfdbfe',
                                            background:'#eff6ff',
                                            color:'#2563eb',
                                            borderRadius:'6px',
                                            padding:'7px',
                                            minWidth:'32px',
                                            minHeight:'32px',
                                            flex:'0 0 34px',
                                            cursor:'pointer',
                                            display:'flex',
                                            alignItems:'center',
                                            justifyContent:'center'
                                        }}
                                    >
                                        <Pencil size={15}/>
                                    </button>}

                                    {canDelete && <button
                                        type="button"
                                        title="Eliminar contenedor"
                                        aria-label={`Eliminar contenedor ${r.code}`}
                                        onClick={()=>onDelete(r)}
                                        style={{
                                            border:'1px solid #f1caca',
                                            background:'#fff5f5',
                                            color:'#dc2626',
                                            borderRadius:'6px',
                                            padding:'7px',
                                            minWidth:'32px',
                                            minHeight:'32px',
                                            flex:'0 0 34px',
                                            cursor:'pointer',
                                            display:'flex',
                                            alignItems:'center',
                                            justifyContent:'center'
                                        }}
                                    >
                                        <Trash2 size={16}/>
                                    </button>}

                                </div>

                            </td>
                            )}

                        </tr>

                    ))}

                </tbody>

            </table>

            {!rows.length&&(
                <div className="no-data">
                    No hay registros para mostrar.
                </div>
            )}

        </div>

    );

}

