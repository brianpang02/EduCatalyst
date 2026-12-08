// Public pages (landing, sign-in, register) lay themselves out edge to edge with their own footer.
export default function PublicLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <main id="main" className="public-main">{children}</main>
    </>
  );
}
