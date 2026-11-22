import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import type { Language } from '../i18n/LanguageContext';
import type { NavSectionId, ThemeMode, ViewMode } from '../ui/theme';
import { CycleLabLogo } from './CycleLabLogo';
import {
  IconCalculations,
  IconDiagram,
  IconGlobe,
  IconLaws,
  IconMoon,
  IconPanelRight,
  IconPause,
  IconPlant,
  IconPlay,
  IconResetCamera,
  IconResults,
  IconSun,
} from './Icons';

interface TopBarProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  flowPlaying: boolean;
  onToggleFlow: () => void;
  theme: ThemeMode;
  onToggleTheme: (next: ThemeMode) => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onResetDefaults: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  onSelectSection,
  viewMode,
  onChangeViewMode,
  flowPlaying,
  onToggleFlow,
  theme,
  onToggleTheme,
  inspectorOpen,
  onToggleInspector,
  onResetDefaults,
}) => {
  const { lang, setLang, t } = useLanguage();

  const sectionTabs: {
    id: NavSectionId;
    label: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'plant', label: t.nav.plant, icon: <IconPlant /> },
    { id: 'diagram', label: t.nav.diagram, icon: <IconDiagram /> },
    { id: 'results', label: t.nav.results, icon: <IconResults /> },
    { id: 'laws', label: t.nav.laws, icon: <IconLaws /> },
    { id: 'calculations', label: t.nav.calculations, icon: <IconCalculations /> },
  ];

  const isPlantStage = activeSection === 'plant' || activeSection === 'parameters';

  return (
    <header className="topbar-float liquid-glass" role="banner">
      <div className="topbar-left-group">
        <CycleLabLogo compact />

        <nav className="topbar-section-tabs" aria-label={t.nav.ariaLabel}>
          {sectionTabs.map((tab) => {
            const isActive =
              tab.id === 'plant' ? isPlantStage : activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={`topbar-tab-btn ${isActive ? 'topbar-tab-active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectSection(tab.id)}
              >
                <span className="topbar-tab-icon">{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="topbar-actions">
        {/* Render Mode Pills: Realistic / X-ray / Temperature */}
        <div
          className="view-modes-pill-inline"
          role="group"
          aria-label={t.viewModes.ariaLabel}
        >
          <button
            type="button"
            className={`view-mode-btn ${viewMode === 'realistic' ? 'view-mode-btn-active' : ''}`}
            onClick={() => onChangeViewMode('realistic')}
            aria-pressed={viewMode === 'realistic'}
          >
            {t.viewModes.realistic}
          </button>
          <button
            type="button"
            className={`view-mode-btn ${viewMode === 'xray' ? 'view-mode-btn-active' : ''}`}
            onClick={() => onChangeViewMode('xray')}
            aria-pressed={viewMode === 'xray'}
          >
            {t.viewModes.xray}
          </button>
          <button
            type="button"
            className={`view-mode-btn ${viewMode === 'temperature' ? 'view-mode-btn-active' : ''}`}
            onClick={() => onChangeViewMode('temperature')}
            aria-pressed={viewMode === 'temperature'}
          >
            {t.viewModes.temperature}
          </button>
        </div>

        {/* Flow Play / Pause Button */}
        <button
          type="button"
          className={`topbar-icon-pill ${flowPlaying ? 'topbar-icon-pill-active' : ''}`}
          onClick={onToggleFlow}
          aria-pressed={flowPlaying}
          title={flowPlaying ? t.animation.pause : t.animation.play}
          aria-label={flowPlaying ? t.animation.pause : t.animation.play}
        >
          {flowPlaying ? <IconPause /> : <IconPlay />}
        </button>

        {/* Language Dropdown EN / FR */}
        <label className="lang-select-pill" aria-label={t.langSwitch.label}>
          <IconGlobe />
          <select
            className="lang-select-native"
            value={lang}
            aria-label={t.langSwitch.label}
            onChange={(e) => setLang(e.target.value as Language)}
          >
            <option value="en">{t.langSwitch.en}</option>
            <option value="fr">{t.langSwitch.fr}</option>
          </select>
        </label>

        {/* Light / Dark Studio Theme Toggle */}
        <div
          className="theme-toggle-pill"
          role="group"
          aria-label={t.topbar.themeToggleAria}
        >
          <button
            type="button"
            className={`theme-segment-btn ${theme === 'light' ? 'theme-segment-active' : ''}`}
            aria-label={t.topbar.lightMode}
            aria-pressed={theme === 'light'}
            onClick={() => onToggleTheme('light')}
          >
            <IconSun />
          </button>
          <button
            type="button"
            className={`theme-segment-btn ${theme === 'dark' ? 'theme-segment-active' : ''}`}
            aria-label={t.topbar.darkMode}
            aria-pressed={theme === 'dark'}
            onClick={() => onToggleTheme('dark')}
          >
            <IconMoon />
          </button>
        </div>

        {/* Reset to Defaults */}
        <button
          type="button"
          className="topbar-reset-btn"
          onClick={onResetDefaults}
          title={t.topbar.resetDefaults}
        >
          <IconResetCamera />
          <span className="topbar-reset-label">{t.topbar.resetDefaults}</span>
        </button>

        {/* Inspector Drawer Toggle */}
        <button
          type="button"
          className={`inspector-toggle-btn ${inspectorOpen ? 'inspector-toggle-active' : ''}`}
          aria-expanded={inspectorOpen}
          onClick={onToggleInspector}
          title={inspectorOpen ? t.viewport.inspectorClose : t.viewport.inspectorOpen}
        >
          <IconPanelRight />
          <span className="inspector-toggle-label">
            {inspectorOpen ? t.viewport.inspectorClose : t.viewport.inspectorOpen}
          </span>
        </button>
      </div>
    </header>
  );
};
