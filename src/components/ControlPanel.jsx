/**
 * ControlPanel – Renders labelled range sliders for DSP parameters.
 *
 * Props:
 *  - controls: Array of { id, label, value, min, max, step, unit, onChange, variant? }
 *  - title: string
 *  - icon: emoji/string
 */
export default function ControlPanel({ controls = [], title = 'Controls', icon = '⚙️' }) {
  return (
    <div className="controls-panel animate-fade-in">
      <div className="controls-panel__title">
        <span>{icon}</span>
        {title}
      </div>
      <div className="controls-grid">
        {controls.map((ctrl) => (
          <div className="control-item" key={ctrl.id}>
            <div className="control-item__label">
              <span>{ctrl.label}</span>
              <span className="control-item__value">
                {typeof ctrl.value === 'number' ? ctrl.value.toFixed(ctrl.step < 1 ? 1 : 0) : ctrl.value}
                {ctrl.unit ? ` ${ctrl.unit}` : ''}
              </span>
            </div>
            <input
              type="range"
              className={`control-slider ${ctrl.variant === 'coral' ? 'control-slider--coral' : ''}`}
              id={ctrl.id}
              min={ctrl.min}
              max={ctrl.max}
              step={ctrl.step || 1}
              value={ctrl.value}
              onChange={(e) => ctrl.onChange(parseFloat(e.target.value))}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
