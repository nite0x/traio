import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type AuthRole } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import "./v2-pages.css";

const ROLES: AuthRole[] = ["owner", "admin", "member", "viewer"];

export default function MembersPage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const members = useQuery({ queryKey: ["workspace-members"], queryFn: api.auth.members });
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Exclude<AuthRole, "owner">>("viewer");
  const invite = useMutation({
    mutationFn: () => api.auth.inviteMember(inviteEmail, inviteRole),
    onSuccess: () => setInviteEmail(""),
  });
  const updateRole = useMutation({
    mutationFn: ({ userId, role }: { userId: number; role: AuthRole }) => api.auth.updateMemberRole(userId, role),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["workspace-members"] }),
  });
  const remove = useMutation({
    mutationFn: api.auth.removeMember,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["workspace-members"] }),
  });

  return (
    <section className="page">
      <header className="page-header"><div className="page-header__left"><h1 className="page-header__title">成员与权限</h1></div></header>
      <form className="page-header" onSubmit={(event) => { event.preventDefault(); invite.mutate(); }}>
        <div className="page-header__left">
          <input type="email" required value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="成员邮箱" />
          <select value={inviteRole} onChange={(event) => setInviteRole(event.target.value as Exclude<AuthRole, "owner">)}>
            <option value="admin">admin</option><option value="member">member</option><option value="viewer">viewer</option>
          </select>
          <button className="row-expand" disabled={invite.isPending}>创建邀请</button>
        </div>
        {invite.error && <span role="alert">{String(invite.error)}</span>}
      </form>
      {members.isLoading && <p>正在载入成员…</p>}
      {members.error && <p role="alert">无法载入成员：{String(members.error)}</p>}
      <div className="table-shell">
        <table>
          <thead><tr><th>成员</th><th>邮箱</th><th>角色</th><th>操作</th></tr></thead>
          <tbody>
            {members.data?.map((member) => {
              const isSelf = member.user_id === auth.principal?.user_id;
              const adminLocked = auth.principal?.role === "admin" && (member.role === "owner" || isSelf);
              return (
                <tr key={member.user_id}>
                  <td>{member.name || "未命名用户"}{isSelf ? "（你）" : ""}</td>
                  <td>{member.email || "—"}</td>
                  <td>
                    <select value={member.role} disabled={adminLocked || updateRole.isPending} onChange={(event) => updateRole.mutate({ userId: member.user_id, role: event.target.value as AuthRole })}>
                      {ROLES.map((role) => <option key={role} value={role}>{role}</option>)}
                    </select>
                  </td>
                  <td><button className="row-expand" disabled={adminLocked || remove.isPending} onClick={() => { if (window.confirm(`移除 ${member.email || member.name}？`)) remove.mutate(member.user_id); }}>移除</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
