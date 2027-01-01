import { useEffect, useId, useRef, useState } from 'react';
import type { Ingredient, ProductReport } from '@/schemas/analysis';
import { Icon } from './ui/Icon';
import { ProductOverview, type ProductProps } from './ProductOverview';
import { ScientificDetails } from './ScientificDetails';

function Features({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const paragraph = useRef<HTMLParagraphElement>(null);
  const id = useId();

  useEffect(() => {
    const element = paragraph.current;
    if (!element || expanded) return;
    const measure = () => setOverflows(element.scrollHeight > element.clientHeight + 1);
    measure();
    let active = true;
    void document.fonts?.ready.then(() => {
      if (active) measure();
    });

    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [text, expanded]);

  return (
    <>
      <p id={id} ref={paragraph} className={expanded ? '' : 'summary-preview'}>
        {text}
      </p>
      {overflows && (
        <button
          className="read-more"
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Show less' : 'Read more'} <Icon name="chevron" size={16} />
        </button>
      )}
    </>
  );
}

function ProductSummary({
  report,
  fields,
}: {
  report: ProductReport;
  fields?: ProductProps['fields'];
}) {
  const { prdFlags } = report;
  const prdFeatures =
    report.prdFeatures ||
    Object.entries(fields ?? {}).find(([key]) => key.trim().toLowerCase() === 'key features')?.[1];
  const flags = prdFlags?.map((flag) => flag.trim()).filter(Boolean) ?? [];
  return (
    <section className="card summary stack-sm">
      <div className="summary-heading">
        <h2>
          <Icon name="report" />
          Product Summary
        </h2>
        {flags.length > 0 && (
          <div className="flags">
            {flags.map((flag, index) => (
              <span key={index}>
                <Icon name="info" size={14} />
                {flag.charAt(0).toUpperCase() + flag.slice(1).replaceAll('_', ' ').toLowerCase()}
              </span>
            ))}
          </div>
        )}
      </div>
      {prdFeatures ? (
        <Features text={prdFeatures} />
      ) : (
        !flags.length && <p>No summary available.</p>
      )}
    </section>
  );
}

function nameOf(ingredient: Ingredient) {
  return ingredient.ingStandardName || ingredient.standardName || 'Unnamed ingredient';
}

function categoryTone(category: Ingredient['ingHealthCategory']) {
  switch (category?.toLowerCase().replaceAll('_', ' ')) {
    case 'very bad':
    case 'bad':
      return 'bad';
    case 'very good':
    case 'good':
      return 'good';
    case 'fair':
      return 'fair';
    default:
      return 'neutral';
  }
}

function IngredientDialog({
  ingredient,
  onClose,
  trigger,
}: {
  ingredient: Ingredient;
  onClose: () => void;
  trigger: HTMLButtonElement;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const {
    ingHealthCategory,
    ingUsage,
    ingRisks,
    diseaseLinkedToIng,
    studyLinks,
    lastAnalysisDate,
  } = ingredient;
  const studies = studyLinks?.filter(Boolean) ?? [];
  const date = lastAnalysisDate && new Date(lastAnalysisDate);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="ingredient-dialog"
      aria-labelledby={titleId}
      onClose={() => {
        onClose();
        trigger.focus({ preventScroll: true });
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          )
            event.currentTarget.close();
        }
      }}
    >
      <header data-tone={categoryTone(ingHealthCategory)}>
        <div className="row">
          <span className="eyebrow">Ingredient details</span>
          <span className="ingredient-category">{ingHealthCategory || 'Unknown'}</span>
        </div>
        <button aria-label="Close ingredient details" onClick={() => dialog.current?.close()}>
          <Icon name="close" size={20} />
        </button>
      </header>
      <div className="dialog-content" tabIndex={0} role="region" aria-labelledby={titleId}>
        <h2 id={titleId}>{nameOf(ingredient)}</h2>
        <p className="evidence-note">
          {ingredient.source === 'ai_estimate' && <strong>AI estimate. </strong>}Risks may be
          theoretical. An association alone does not establish cause and effect.
        </p>
        <dl>
          <dt>Usage in Product</dt>
          <dd>{ingUsage || 'Not available'}</dd>
          <dt>Risks</dt>
          <dd>{ingRisks || 'Not available'}</dd>
          <dt>Associated Diseases</dt>
          <dd>{diseaseLinkedToIng || 'Not available'}</dd>
          {studies.length > 0 && (
            <>
              <dt>Associated Studies</dt>
              <dd>
                {studies.map((study, index) => {
                  const { url, title } =
                    typeof study === 'string' ? { url: study, title: null } : study;
                  return (
                    <a key={index} href={url} target="_blank" rel="noopener noreferrer">
                      {title || url} <Icon name="external" size={16} />
                    </a>
                  );
                })}
              </dd>
            </>
          )}
          <dt>Ingredient Last Analysis Date</dt>
          <dd>
            {date && !Number.isNaN(date.getTime()) ? (
              <time dateTime={lastAnalysisDate ?? undefined}>
                {date.toLocaleDateString(undefined, { dateStyle: 'long' })}
              </time>
            ) : (
              'Not available'
            )}
          </dd>
        </dl>
      </div>
    </dialog>
  );
}

export function ProductAnalysis({ report, ...product }: ProductProps & { report: ProductReport }) {
  const [selected, setSelected] = useState<{
    ingredient: Ingredient;
    trigger: HTMLButtonElement;
  } | null>(null);
  const ingredients = report.ingredients ?? [];
  return (
    <article className="report">
      <ProductOverview report={report} {...product} />
      {report.status === 'partial' && (
        <div className="partial-notice" role="status">
          <Icon name="info" size={16} />
          <span>
            <strong>Partial analysis</strong> · Some ingredient details are unavailable.
          </span>
        </div>
      )}
      <div className="report-body">
        <div className="report-summary">
          <ProductSummary report={report} fields={product.fields} />
          <ScientificDetails report={report} />
        </div>
        <section className="card ingredients">
          <h2>
            <Icon name="leaf" size={20} />
            Key Ingredients <span className="ingredient-count">{ingredients.length}</span>
          </h2>
          {ingredients.length ? (
            <table aria-label="Key Ingredients">
              <tbody>
                {ingredients.map((ingredient, index) => (
                  <tr key={index} data-tone={categoryTone(ingredient.ingHealthCategory)}>
                    <th scope="row">
                      <button
                        aria-haspopup="dialog"
                        onClick={(event) =>
                          setSelected({ ingredient, trigger: event.currentTarget })
                        }
                      >
                        <span className="indicator" aria-hidden="true" />
                        <span>{nameOf(ingredient)}</span>
                        <span className="ingredient-category">
                          {ingredient.ingHealthCategory || 'Unknown'}
                        </span>
                        <Icon name="chevron" size={16} />
                      </button>
                    </th>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No ingredients available.</p>
          )}
        </section>
      </div>
      {report.contaminantStudy === null && (
        <p className="report-disclaimer">Contaminant results unavailable.</p>
      )}
      {report.disclaimer && <p className="report-disclaimer">{report.disclaimer}</p>}
      {selected && <IngredientDialog {...selected} onClose={() => setSelected(null)} />}
    </article>
  );
}
