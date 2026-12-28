// RoamCut. Author: Ajay Reddy Gopu
import { termsVersion, type Section } from '@roamcut/shared';

/** The terms or the privacy notice, a heading at a time. */
export function Legal({ title, sections }: { title: string; sections: Section[] }) {
  return (
    <section className="flex flex-col gap-5">
      <h1 className="text-3xl">{title}</h1>
      {sections.map((s) => (
        <div key={s.title} className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">{s.title}</h2>
          <p className="text-muted-foreground">{s.text}</p>
        </div>
      ))}
      <p className="text-muted-foreground">Last changed on {termsVersion.split('-').reverse().join('/')}.</p>
    </section>
  );
}
