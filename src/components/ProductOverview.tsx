import { useState } from 'react';
import type { ProductMetadata } from '@/schemas/analysis';
import { HttpUrlSchema } from '@/schemas/common';
import { Icon } from './ui/Icon';
import '@/styles/report.css';

export interface ProductProps {
  fallbackName: string;
  fields?: Record<string, string>;
}

// Decorative botanical engraving for products with no usable photo.
export function Sprig() {
  return (
    <svg
      className="sprig"
      aria-hidden="true"
      viewBox="0 0 144 124"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
    >
      <circle cx="76" cy="62" r="54" fill="var(--bg-subtle)" stroke="none" />
      <circle cx="76" cy="62" r="60" strokeDasharray="1 5" opacity=".45" />
      <path d="M20 120Q70 85 91 37M53 91l-8-18m27-6 28-5" strokeWidth="1.6" />
      {[
        'translate(83 51) rotate(44) scale(.86)',
        'translate(72 67) rotate(82) scale(1.03)',
        'translate(53 91) rotate(-17) scale(.86)',
        'translate(41 102) rotate(90) scale(.88)',
        'translate(73 66) rotate(4) scale(1.02)',
      ].map((transform) => (
        <g key={transform} transform={transform} strokeWidth=".85">
          <path d="M0 0C-13-12-14-28 1-51 5-40 23-23 0 0Z" fill="var(--botanical-fill)" />
          <path
            d="M0 0Q3-21 1-48M1-7Q-5-13-9-23m10 8Q-5-21-8-30m10 7Q-4-29-6-36m8 5-5-11M1-8Q8-15 11-24m-9 8 8-14m-8 6 6-12m-6 4 4-9"
            opacity=".85"
          />
        </g>
      ))}
      <path d="M25 27v10m-5-5h10m88 53v8m-4-4h8" />
      <circle cx="123" cy="24" r="2" fill="currentColor" />
    </svg>
  );
}

export function ProductOverview({
  report = {},
  fallbackName,
  fields = {},
}: ProductProps & { report?: ProductMetadata }) {
  const [broken, setBroken] = useState<string>();
  const labels = new Map(
    Object.entries(fields).map(([key, value]) => [key.trim().toLowerCase(), value.trim()]),
  );
  const field = (...names: string[]) => names.map((key) => labels.get(key)).find(Boolean);
  const brand = report.brand || report.prdBrand || field('brand', 'brand name');
  const category = report.prdType || field('category', 'product type', 'type');
  const country = report.country || field('country of origin', 'origin', 'country');
  const size = report.size || field('pack size', 'net quantity', 'net weight', 'unit', 'size');
  const image = HttpUrlSchema.safeParse(
    report.prdImage || field('product image', 'image url', 'product image url'),
  ).data;
  const allergens = [
    ...new Set(
      [
        report.allergenInformation,
        report.allergens,
        field(
          'allergen information',
          'allergens',
          'allergen',
          'allergen advice',
          'allergy advice',
          'allergy information',
        ),
      ]
        .flat()
        .map((value) => value?.trim())
        .filter(Boolean),
    ),
  ];
  return (
    <>
      <div className="product-overview">
        <div className="product-heading">
          <div className="eyebrow">{brand || category || 'Product overview'}</div>
          <h1>{report.prdName || fallbackName}</h1>
          <div className="facts">
            {brand && category && <span>{category}</span>}
            {country && (
              <span>
                <Icon name="globe" size={15} />
                {country}
              </span>
            )}
            {size && (
              <span>
                <Icon name="pack" size={16} />
                {size}
              </span>
            )}
          </div>
        </div>
        {image && image !== broken ? (
          <img
            className="product-photo"
            src={image}
            referrerPolicy="no-referrer"
            alt=""
            onError={() => setBroken(image)}
          />
        ) : (
          <Sprig />
        )}
      </div>
      {allergens.length > 0 && (
        <div className="allergens">
          <Icon name="alert" />
          <div>
            <strong>Allergen information</strong>
            <div>{allergens.join(' · ')}</div>
          </div>
        </div>
      )}
    </>
  );
}

export function AnalysisLoading({ reading = false }: { reading?: boolean }) {
  return (
    <section className="card loading stack-sm" role="status">
      <h2>
        <Icon name="scan" />
        {reading ? 'Reading page…' : 'Analysing ingredients…'}
      </h2>
      {!reading && (
        <p>
          You can close this popup. We’ll check every 30 seconds while the product page stays open.
        </p>
      )}
      <div className="skeleton" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </section>
  );
}
