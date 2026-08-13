/**
 * SignalFlowDiagram – A horizontal visual pipeline showing what stage the signal is in.
 *
 * Props:
 *  - stages: Array of { id, label, icon }
 *  - activeStages: Set of stage IDs currently active
 */
export default function SignalFlowDiagram({ stages = [], activeStages = new Set() }) {
  return (
    <div className="signal-pipeline animate-fade-in">
      {stages.map((stage, i) => {
        const isActive = activeStages.has(stage.id);
        return (
          <div key={stage.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div className={`pipeline-stage ${isActive ? 'pipeline-stage--active' : 'pipeline-stage--idle'}`}>
              <span>{stage.icon}</span>
              <span>{stage.label}</span>
            </div>
            {i < stages.length - 1 && (
              <span className={`pipeline-arrow ${isActive ? 'pipeline-arrow--active' : ''}`}>
                →
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
