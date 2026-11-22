import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';

export const CalculationsPlaceholder: React.FC = () => {
  const { t } = useLanguage();

  return (
    <section className="panel-card liquid-glass" aria-label={t.calculations.title}>
      <div className="inspector-title-row">
        <h2 className="panel-heading">{t.calculations.title}</h2>
        <span className="panel-status-tag">{t.calculations.placeholderBadge}</span>
      </div>
      <p className="inspector-role">{t.calculations.subtitle}</p>
      <div className="law-card">
        <p className="law-explanation">{t.calculations.placeholderBody}</p>
      </div>
    </section>
  );
};
