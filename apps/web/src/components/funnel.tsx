// RoamCut. Author: Ajay Reddy Gopu
/** Steps from seeing an offer to using it. Each bar is true to scale, with its number outside. */
export function Funnel({ steps }: { steps: { name: string; value: number }[] }) {
  const top = Math.max(...steps.map((s) => s.value), 1);
  return (
    <ol className="flex flex-col gap-3">
      {steps.map((step, i) => (
        <li key={step.name} className="grid animate-rise grid-cols-[8.5rem_1fr] items-center gap-3" style={{ animationDelay: `${i * 80}ms` }}>
          <span className="font-medium">{step.name}</span>
          <span className="flex min-w-0 items-center gap-3">
            <span className="h-9 rounded-r-md bg-[linear-gradient(90deg,#17479e,#2f8fd8)]" style={{ width: `calc((100% - 9rem) * ${step.value / top})`, minWidth: step.value ? 4 : 0 }} />
            <span className="whitespace-nowrap tabular-nums"><b className="font-semibold">{step.value.toLocaleString('en-GB')}</b>{i > 0 && (steps[i - 1]?.value ?? 0) > 0 && <span className="text-muted-foreground">{`  ${Math.round((step.value / steps[i - 1]!.value) * 100)}% went on`}</span>}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
