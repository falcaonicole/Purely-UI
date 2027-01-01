import type { ProductReport } from '@/schemas/analysis';
import { Icon } from './ui/Icon';

const statuses = {
  detected: 'Detected',
  not_detected: 'Not detected',
  not_tested: 'Not tested',
  unavailable: 'Unavailable',
};
type Result = NonNullable<ProductReport['contaminantStudy']>['results'][number];

function LabResult({ result }: { result: Result }) {
  const { name, status, concentration, unit, basis, assessment, details, benchmark } = result;
  const measured = status === 'detected' && concentration != null && !!unit;
  // Only compare like units on an explicitly shared basis. No inferred conversions.
  const reference = benchmark?.value;
  const comparable =
    measured &&
    reference != null &&
    reference > 0 &&
    benchmark?.unit === unit &&
    basis &&
    basis === benchmark?.basis;
  return (
    <details className="lab-result">
      <summary>
        <strong>{name}</strong>
        <span>
          {statuses[status]}
          {measured && (
            <>
              {' '}
              · {concentration} {unit}
            </>
          )}
        </span>
        <Icon name="chevron" />
      </summary>
      {status === 'detected' && !measured && <p>Concentration unavailable</p>}
      {measured && basis && <p>Measurement basis · {basis}</p>}
      {assessment && (status === 'detected' || status === 'not_detected') && (
        <p>Assessment · {assessment}</p>
      )}
      {benchmark?.value != null && benchmark.unit && (
        <p>
          Benchmark · {benchmark.value} {benchmark.unit} {benchmark.basis} {benchmark.source}
        </p>
      )}
      {comparable && (
        <div className="comparison" aria-hidden="true">
          <span>Measured</span>
          <i style={{ width: (concentration / Math.max(concentration, reference)) * 100 + '%' }} />
          <span>Benchmark</span>
          <i style={{ width: (reference / Math.max(concentration, reference)) * 100 + '%' }} />
        </div>
      )}
      <p>{details || 'No further laboratory notes available.'}</p>
    </details>
  );
}

export function ScientificDetails({ report }: { report: ProductReport }) {
  const { contaminantStudy: study, novaGroup } = report;
  return (
    <>
      {study && (
        <section className="card stack-sm">
          <h2>
            <Icon name="lab" />
            Contaminants
          </h2>
          {(study.laboratory || study.source || study.testDate) && (
            <p>
              {[study.laboratory, study.source, study.testDate && 'Test date · ' + study.testDate]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {study.results.length ? (
            study.results.map((result, i) => <LabResult key={i} result={result} />)
          ) : (
            <p>Results unavailable.</p>
          )}
        </section>
      )}
      {novaGroup && (
        <section className="card stack-sm">
          <h2>
            <Icon name="layers" />
            NOVA processing group
          </h2>
          <div className="nova" aria-hidden="true">
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className={novaGroup === n ? 'selected' : ''}>
                {n}
              </span>
            ))}
          </div>
          <strong>Group {novaGroup}</strong>
          <p>NOVA describes processing. It does not rate the overall health impact of a food.</p>
        </section>
      )}
    </>
  );
}
