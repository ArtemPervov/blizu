import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, BookOpen, Check, Search, ShieldCheck, UserRound, Users } from "lucide-react";
import { systemRoles, type AdminSummary, type AdminUser, type RoleAudit } from "../shared/admin";
import type { SystemRole } from "../shared/core-categories";
import type { OperatorPageResult } from "../shared/operator";
import { hasSystemRole } from "../shared/types";
import { ApiError, api, date, json, useAuth, useToast, useUiText } from "./lib";
import { cityName } from "./market-copy";
import { useI18n } from "./lib";
import { Empty, ErrorState, Field, FormError, Loading, Modal } from "./components/ui";

const roleLabels = { admin: "ui.adminRole", arbiter: "ui.arbitrator" } as const;
const statusLabels = { active: "ui.active", pending_charter: "ui.memberPendingCharter", suspended: "ui.memberSuspended", blocked: "ui.blocked" } as const;

function RoleBadges({ roles }: { roles: SystemRole[] }) {
  const tr = useUiText();
  return <span className="admin-role-badges">{roles.length ? roles.map(role =>
    <span key={role} className={`admin-role-pill is-${role}`}>{tr(roleLabels[role])}</span>
  ) : <span className="muted small">{tr("ui.adminNoSystemRoles")}</span>}</span>;
}

export function AdminPage({ requireLogin }: { requireLogin: () => void }) {
  const tr = useUiText();
  const { language } = useI18n();
  const { user, loading, refresh } = useAuth();
  const allowed = hasSystemRole(user ?? undefined, "admin");
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "audit" ? "audit" : "users";
  const q = (params.get("q") ?? "").slice(0,200);
  const role = ["admin","arbiter","member"].includes(params.get("role") ?? "") ? params.get("role")! : "all";
  const page = Math.max(1,Math.min(100000,Number.parseInt(params.get("page") ?? "1",10) || 1));
  const [search, setSearch] = useState(q);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  useEffect(() => { setSearch(q); setEditing(null); }, [q,role,tab,page]);
  const update = (values: Record<string,string>) => setParams(current => {
    const next = new URLSearchParams(current);
    Object.entries(values).forEach(([key,value]) => value ? next.set(key,value) : next.delete(key));
    return next;
  });
  const summary = useQuery({ queryKey:["admin","summary",user?.id], queryFn:()=>api<AdminSummary>("/admin/summary"), enabled:allowed, retry:false, refetchInterval:30000 });
  const result = useQuery({
    queryKey:["admin",tab,user?.id,q,role,page], enabled:allowed, retry:false, refetchInterval:30000,
    queryFn:({signal})=>api<OperatorPageResult<AdminUser | RoleAudit>>(`/admin/${tab}?${new URLSearchParams({q,role,page:String(page)})}`,{signal}),
  });
  const denied = [result.error,summary.error].some(error => error instanceof ApiError && error.code === "ADMIN_ONLY");
  useEffect(() => { if (denied) { setEditing(null); void refresh(); } }, [denied]);
  useEffect(() => {
    if (result.data && !result.isFetching && page > Math.max(1,Math.ceil(result.data.total/result.data.pageSize)))
      update({page:String(Math.max(1,Math.ceil(result.data.total/result.data.pageSize)))});
  },[result.data,result.isFetching,page]);
  if (loading) return <div className="page-shell"><Loading /></div>;
  if (!user || !allowed || denied) return <div className="page-shell refined-page"><Empty
    title={tr("ui.adminPageTitle")} description={tr("ui.adminOnly")}>
    {!user ? <button className="button primary" onClick={requireLogin}><UserRound size={17}/>{tr("ui.signInToYourAccount")}</button>
      : <Link to="/dashboard" className="button secondary">{tr("ui.backToMyAccount")}<ArrowRight size={16}/></Link>}
  </Empty></div>;
  return <div className="page-shell refined-page operator-page admin-page">
    <div className="page-breadcrumb"><Link to="/dashboard">{tr("ui.myAccount")}</Link><span>/</span><span>{tr("ui.adminPageTitle")}</span></div>
    <div className="workspace-heading operator-heading">
      <div><span className="section-kicker">{tr("ui.blizuTeam")}</span><h1>{tr("ui.adminPageTitle")}</h1><p>{tr("ui.adminPageIntro")}</p></div>
      <Link to="/operator" className="button secondary"><ShieldCheck size={17}/>{tr("ui.operatorDashboard")}</Link>
    </div>
    {summary.error && <ErrorState error={summary.error} retry={summary.refetch}/>}
    <div className="admin-summary" aria-label={tr("ui.adminRoleOverview")}>
      {([
        ["admin","ui.adminAdministrators",summary.data?.admins,ShieldCheck],
        ["arbiter","ui.adminArbiters",summary.data?.arbiters,ShieldCheck],
        ["all","ui.users",summary.data?.users,Users],
      ] as const).map(([value,label,total,Icon]) => <button key={value} className="glass-panel" onClick={()=>update({tab:"users",role:value,page:"1",q:""})}>
        <span><Icon size={18}/>{tr(label)}</span><strong>{total ?? "—"}</strong><ArrowRight size={16}/>
      </button>)}
    </div>
    <p className="admin-policy"><ShieldCheck size={17}/>{tr("ui.adminRolePolicy")}</p>
    <nav className="tabs operator-tabs" aria-label={tr("ui.adminSections")}>
      <button className={tab === "users" ? "active" : ""} onClick={()=>update({tab:"users",page:"1",q:""})}><Users size={17}/>{tr("ui.adminUsersAndRoles")}</button>
      <button className={tab === "audit" ? "active" : ""} onClick={()=>update({tab:"audit",page:"1",q:""})}><BookOpen size={17}/>{tr("ui.adminRoleHistory")}</button>
    </nav>
    <div className="operator-toolbar glass-panel">
      <form role="search" onSubmit={event=>{event.preventDefault();update({q:search.trim(),page:"1"});}}>
        <Search size={18}/><input aria-label={tr("ui.adminSearch")} placeholder={tr("ui.adminSearchPlaceholder")} value={search} maxLength={200} onChange={event=>setSearch(event.target.value)}/>
        <button className="button secondary" type="submit">{tr("ui.adminSearchSubmit")}</button>
      </form>
      {tab === "users" && <select aria-label={tr("ui.adminRoleFilter")} value={role} onChange={event=>update({role:event.target.value,page:"1"})}>
        {([ ["all","ui.adminAllRoles"],["admin","ui.adminAdministrators"],["arbiter","ui.adminArbiters"],["member","ui.adminNoSystemRoles"] ] as const).map(([value,label])=><option key={value} value={value}>{tr(label)}</option>)}
      </select>}
    </div>
    <div className="operator-results"><span aria-live="polite">{tr("ui.adminResults",String(result.data?.total ?? 0))}</span>
      {(q || role !== "all") && <button onClick={()=>update({q:"",role:"all",page:"1"})}>{tr("ui.resetFilters")}</button>}
    </div>
    {result.isPending ? <Loading/> : result.error ? <ErrorState error={result.error} retry={result.refetch}/> : !result.data?.items.length ?
      <Empty title={tr("ui.adminEmpty")} description={tr("ui.adminEmptyHint")}/> : <>
      {tab === "users" ? <div className="operator-table-scroll"><table className="operator-table admin-users-table" aria-label={tr("ui.adminUsersAndRoles")}>
        <thead><tr><th scope="col">{tr("ui.user")}</th><th scope="col">{tr("ui.adminSystemRoles")}</th><th scope="col">{tr("ui.status")}</th><th scope="col">{tr("ui.actions")}</th></tr></thead>
        <tbody>{(result.data.items as AdminUser[]).map(item=><tr key={item.id}>
          <td className="operator-main-cell" data-label={tr("ui.user")}><strong>{item.name}{item.id === user.id && <span className="admin-you">{tr("ui.adminYou")}</span>}</strong>
            {item.email && <span>{item.email}</span>}{(item.telegram || item.telegramId) && <span>{item.telegram ? `@${item.telegram}` : tr("ui.adminTelegramId",item.telegramId ?? "")}</span>}
            <small>{cityName(item.city,language)} · <span className="admin-user-id">{item.id}</span></small>
          </td>
          <td data-label={tr("ui.adminSystemRoles")}><RoleBadges roles={item.systemRoles}/></td>
          <td data-label={tr("ui.status")}><span className={`admin-status is-${item.status}`}>{tr(statusLabels[item.status])}</span></td>
          <td className="operator-actions" data-label={tr("ui.actions")}><button className="button secondary" onClick={()=>setEditing(item)}><ShieldCheck size={16}/>{tr("ui.adminEditRoles")}</button></td>
        </tr>)}</tbody>
      </table></div> : <ol className="admin-audit" aria-label={tr("ui.adminRoleHistory")}>
        {(result.data.items as RoleAudit[]).map(item=><li className="glass-panel" key={item.id}>
          <header><strong>{item.targetLabel}</strong><time dateTime={item.createdAt}>{date(item.createdAt)}</time></header>
          <div className="admin-audit-change"><RoleBadges roles={item.before}/><ArrowRight size={17}/><RoleBadges roles={item.after}/></div>
          <p>{item.reason}</p><small>{tr("ui.adminChangedBy",item.actorName)}</small>
        </li>)}
      </ol>}
      <nav className="admin-pagination" aria-label={tr("ui.adminPagination")}>
        <button className="button secondary" disabled={page<=1 || result.isFetching} onClick={()=>update({page:String(page-1)})}><ArrowLeft size={16}/>{tr("ui.adminPrevious")}</button>
        <span>{tr("ui.adminPageOf",String(page),String(Math.max(1,Math.ceil(result.data.total/result.data.pageSize))))}</span>
        <button className="button secondary" disabled={page*result.data.pageSize>=result.data.total || result.isFetching} onClick={()=>update({page:String(page+1)})}>{tr("ui.adminNext")}<ArrowRight size={16}/></button>
      </nav>
    </>}
    {editing && <RoleEditor key={editing.id} member={editing} self={editing.id === user.id} onClose={()=>setEditing(null)}/>}
  </div>;
}

function RoleEditor({ member, self, onClose }: { member: AdminUser; self: boolean; onClose:()=>void }) {
  const tr=useUiText();
  const {refresh}=useAuth();
  const toast=useToast();
  const client=useQueryClient();
  const [roles,setRoles]=useState<SystemRole[]>(member.systemRoles);
  const [reason,setReason]=useState("");
  const dirty=JSON.stringify([...roles].sort()) !== JSON.stringify([...member.systemRoles].sort());
  const save=useMutation({
    mutationFn:()=>api(`/admin/users/${encodeURIComponent(member.id)}/roles`,{method:"PATCH",body:json({roles,expectedRoles:member.systemRoles,reason})}),
    onSuccess:async()=>{
      onClose();
      toast(tr("ui.adminRolesSaved"),"success");
      await refresh();
      for(const key of ["admin","operator","dashboard"]) void client.invalidateQueries({queryKey:[key]});
    },
    onError:error=>{if(error instanceof ApiError && error.code === "ROLE_CONFLICT") void client.invalidateQueries({queryKey:["admin","users"]});},
  });
  return <Modal title={tr("ui.adminEditRoles")} className="admin-role-modal" onClose={()=>{if(!save.isPending) onClose();}}>
    <p className="admin-modal-person"><strong>{member.name}</strong><small>{member.id}</small></p>
    <form className="form-stack" onSubmit={event=>{event.preventDefault();if(dirty && reason.trim().length>=10 && !save.isPending) save.mutate();}}>
      <fieldset className="admin-role-options" disabled={save.isPending}><legend>{tr("ui.adminSystemRoles")}</legend>
        {systemRoles.map(role=><label key={role} className={`admin-role-option${roles.includes(role) ? " is-selected" : ""}`}>
          <input type="checkbox" checked={roles.includes(role)} onChange={event=>setRoles(current=>event.target.checked ? [...current,role] : current.filter(value=>value!==role))}/>
          <span><strong>{tr(roleLabels[role])}</strong><small>{tr(role === "admin" ? "ui.adminRoleDescription" : "ui.adminArbiterDescription")}</small></span>
        </label>)}
      </fieldset>
      <p className="form-note">{tr("ui.adminRoleCombination")}</p>
      {self && member.systemRoles.includes("admin") && !roles.includes("admin") && <p className="form-note" role="status">{tr("ui.adminSelfRevoke")}</p>}
      <Field label={tr("ui.reasonForTheDecision")}><textarea rows={3} value={reason} onChange={event=>setReason(event.target.value)} minLength={10} maxLength={2000} required disabled={save.isPending} placeholder={tr("ui.adminReasonPlaceholder")}/></Field>
      <FormError message={save.error?.message}/>
      <div className="admin-modal-actions"><button type="button" className="button secondary" disabled={save.isPending} onClick={onClose}>{tr("ui.cancel")}</button>
        <button type="submit" className="button primary" disabled={!dirty || reason.trim().length<10 || save.isPending}><Check size={17}/>{save.isPending ? tr("ui.saving") : tr("ui.adminSaveRoles")}</button></div>
    </form>
  </Modal>;
}
