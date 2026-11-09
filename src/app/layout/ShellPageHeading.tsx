export function ShellPageHeading({ title, description }: { title: string; description?: string }) {
  return (
    <header className="shell-page-heading">
      <div className="shell-heading">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div id="page-header-actions" />
    </header>
  );
}
