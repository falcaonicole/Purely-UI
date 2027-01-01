import type { ReactNode } from 'react';
import type { PageItem } from '@/schemas/workspace';
import { Icon } from './ui/Icon';

export function LabelFields({
  fields,
  title,
  children,
}: {
  fields: Record<string, string>;
  title: string;
  children?: ReactNode;
}) {
  return (
    <details className="source-fields">
      <summary>
        <Icon name="chevron" size={16} />
        {title}
      </summary>
      <dl tabIndex={0} aria-label={title}>
        {Object.entries(fields).map(([key, value]) => (
          <div key={key}>
            <dt>{key === 'productName' ? 'Product name' : key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </details>
  );
}

export function ProductFields({ item }: { item: PageItem }) {
  if (!item.product) return null;
  return (
    <LabelFields
      fields={item.product.fields}
      title={`Product details (${Object.keys(item.product.fields).length})`}
    />
  );
}
