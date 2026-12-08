import { Link } from "react-router-dom";

export default function ForbiddenPage() {
  return (
    <section className="page">
      <header className="page-header"><div className="page-header__left"><h1 className="page-header__title">没有访问权限</h1></div></header>
      <p>当前角色没有执行此操作所需的权限。</p>
      <p><Link to="/">返回资产总览</Link></p>
    </section>
  );
}
