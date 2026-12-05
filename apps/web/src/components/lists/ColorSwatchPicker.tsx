export const LIST_COLORS = ['#6868b4', '#3361ff', '#8db749', '#db8709', '#d89f62', '#df2409', '#0f766e', '#64748b']

export function ColorSwatchPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (color: string) => void
}) {
  return (
    <div className="stack" style={{ gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Color</span>
      <div className="swatch-row">
        {LIST_COLORS.map(swatch => (
          <button
            key={swatch}
            type="button"
            aria-label={'Color ' + swatch}
            className={'swatch-btn' + (value.toLowerCase() === swatch.toLowerCase() ? ' active' : '')}
            style={{ background: swatch }}
            onClick={() => onChange(swatch)}
          />
        ))}
        <input
          type="color"
          aria-label="Custom color"
          title="Custom color"
          value={value}
          onChange={event => onChange(event.target.value)}
          style={{ width: 28, height: 28, minHeight: 28, padding: 2, borderRadius: 99 }}
        />
      </div>
    </div>
  )
}
