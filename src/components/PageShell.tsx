type Props = {
  title: string;
  /** Tombol atau tautan di kanan judul. */
  actions?: React.ReactNode;
  children?: React.ReactNode;
};

/** Kerangka halaman: judul besar + isi. Nav dipasang di layout root. */
export default function PageShell({ title, actions, children }: Props) {
  return (
    <section className="flex flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-4xl leading-none font-extrabold">{title}</h1>
        {actions}
      </div>
      {children}
    </section>
  );
}
