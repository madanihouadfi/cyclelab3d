import React, { useEffect, useMemo, useState } from 'react';
import { CalculationsPlaceholder } from './components/CalculationsPlaceholder';
import { ComponentInspector } from './components/ComponentInspector';
import {
  IconCalculations,
  IconClose,
  IconDiagram,
  IconLaws,
  IconParameters,
  IconPlant,
  IconResults,
} from './components/Icons';
import { PlantScene3D } from './components/PlantScene3D';
import { KpiStripCards, ResultsPanel } from './components/ResultsPanel';
import { SliderPanel } from './components/SliderPanel';
import { TopBar } from './components/TopBar';
import { TsDiagram } from './components/TsDiagram';
import { useLanguage } from './i18n/LanguageContext';
import {
  buildCycleViewModel,
  DEFAULT_PARAMETERS,
  PLANT_COMPONENTS,
  solveCombinedCycle,
  type ComponentId,
} from './physics';
import { ENERGY_FLOW_ORDER } from './scene/animationParams';
import type { NavSectionId, ThemeMode, ViewMode } from './ui/theme';

const VALID_SECTIONS: NavSectionId[] = [
  'plant',
  'parameters',
  'laws',
  'calculations',
  'diagram',
  'results',
];

export const App: React.FC = () => {
  const { t } = useLanguage();

  const initialParams = useMemo(
    () =>
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search)
        : new URLSearchParams(),
    [],
  );

  // Default to Light Architectural Studio (matching reference imagery); support ?theme=dark override
  const [theme, setTheme] = useState<ThemeMode>(() =>
    initialParams.get('theme') === 'dark' ? 'dark' : 'light',
  );

  const [activeSection, setActiveSection] = useState<NavSectionId>(() => {
    const sec = initialParams.get('section') as NavSectionId | null;
    if (sec && VALID_SECTIONS.includes(sec)) {
      return sec;
    }
    return 'plant';
  });

  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const v = initialParams.get('view');
    if (v === 'xray' || v === 'temperature' || v === 'realistic') {
      return v;
    }
    return 'realistic';
  });

  const [T3_K, setT3_K] = useState<number>(DEFAULT_PARAMETERS.T3_K);
  const [rp, setRp] = useState<number>(DEFAULT_PARAMETERS.rp);
  const [selectedComponent, setSelectedComponent] = useState<ComponentId>(() => {
    const focusParam = initialParams.get('focus') as ComponentId | null;
    return focusParam ?? 'gasTurbine';
  });
  const [focusSeq, setFocusSeq] = useState<number>(0);
  const [flowPlaying, setFlowPlaying] = useState<boolean>(true);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(() => {
    if (initialParams.get('inspector') === '0') return false;
    return typeof window !== 'undefined' ? window.innerWidth >= 1280 : true;
  });
  const [sheetExpanded, setSheetExpanded] = useState<boolean>(
    () => initialParams.get('sheet') === '1',
  );
  const [showcaseMode, setShowcaseMode] = useState<boolean>(
    () => initialParams.get('showcase') === '1',
  );
  const [resetSignal, setResetSignal] = useState<number>(0);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = theme;
      const bgHex = theme === 'light' ? '#eae8e3' : '#0c1016';
      document.documentElement.style.backgroundColor = bgHex;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', bgHex);
      }
    }
  }, [theme]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeSection !== 'plant') {
        setActiveSection('plant');
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [activeSection]);

  const cycleResult = useMemo(
    () =>
      solveCombinedCycle({
        T3_K,
        rp,
      }),
    [T3_K, rp],
  );

  const vm = useMemo(() => buildCycleViewModel(cycleResult), [cycleResult]);

  const componentMetaMap = useMemo(() => {
    const m: Partial<Record<ComponentId, (typeof PLANT_COMPONENTS)[number]>> = {};
    for (const c of PLANT_COMPONENTS) {
      m[c.id] = c;
    }
    return m;
  }, []);

  const handleSelectComponent3D = (id: ComponentId) => {
    setSelectedComponent(id);
    if (!showcaseMode) {
      setSheetExpanded(true);
    }
  };

  const handleSelectComponentDock = (id: ComponentId) => {
    setSelectedComponent(id);
    setFocusSeq((s) => s + 1);
    if (!showcaseMode) {
      setInspectorOpen(true);
      setSheetExpanded(true);
    }
  };

  const handleSelectSection = (section: NavSectionId) => {
    if (section === 'parameters') {
      setActiveSection('plant');
      setInspectorOpen(true);
      setSheetExpanded(true);
    } else {
      setActiveSection(section);
    }
    if (showcaseMode) {
      setShowcaseMode(false);
    }
  };

  const handleResetDefaults = () => {
    setT3_K(DEFAULT_PARAMETERS.T3_K);
    setRp(DEFAULT_PARAMETERS.rp);
    setSelectedComponent('gasTurbine');
    setViewMode('realistic');
    setResetSignal((c) => c + 1);
  };

  const showOverlaySheet =
    !showcaseMode && activeSection !== 'plant' && activeSection !== 'parameters';

  const renderOverlayContent = () => {
    switch (activeSection) {
      case 'diagram':
        return <TsDiagram result={cycleResult} fullPage />;
      case 'results':
        return <ResultsPanel vm={vm} />;
      case 'laws':
        return (
          <div className="overlay-laws-grid">
            <SliderPanel
              result={cycleResult}
              vm={vm}
              onChangeT3={setT3_K}
              onChangeRp={setRp}
            />
            <ComponentInspector
              selectedComponent={selectedComponent}
              result={cycleResult}
              vm={vm}
            />
          </div>
        );
      case 'calculations':
        return <CalculationsPlaceholder result={cycleResult} vm={vm} />;
      default:
        return null;
    }
  };

  const mobileTabs: {
    id: NavSectionId;
    label: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'plant', label: t.nav.plant, icon: <IconPlant /> },
    { id: 'parameters', label: t.nav.parameters, icon: <IconParameters /> },
    { id: 'laws', label: t.nav.laws, icon: <IconLaws /> },
    { id: 'calculations', label: t.nav.calculations, icon: <IconCalculations /> },
    { id: 'diagram', label: t.nav.diagram, icon: <IconDiagram /> },
    { id: 'results', label: t.nav.results, icon: <IconResults /> },
  ];

  return (
    <div
      className={`app-stage ${showcaseMode ? 'app-stage-showcase' : ''}`}
      data-theme={theme}
    >
      {/* Full-Bleed Persistent 3D Turbomachinery Stage */}
      <PlantScene3D
        result={cycleResult}
        selectedComponent={selectedComponent}
        focusSeq={focusSeq}
        onSelectComponent={handleSelectComponent3D}
        flowPlaying={flowPlaying}
        showcaseMode={showcaseMode}
        onToggleShowcase={() => setShowcaseMode((prev) => !prev)}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        theme={theme}
        resetSignal={resetSignal}
      />

      {/* Floating Top Bar */}
      <TopBar
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        flowPlaying={flowPlaying}
        onToggleFlow={() => setFlowPlaying((prev) => !prev)}
        theme={theme}
        onToggleTheme={setTheme}
        inspectorOpen={inspectorOpen}
        onToggleInspector={() => setInspectorOpen((prev) => !prev)}
        onResetDefaults={handleResetDefaults}
      />

      {/* Right Floating Collapsible Engineering Drawer (Desktop / Tablet) */}
      {!showcaseMode && inspectorOpen && !showOverlaySheet && (
        <aside
          className="inspector-drawer liquid-glass"
          aria-label={t.components.selectedTitle}
        >
          <div className="inspector-drawer-scroll">
            <SliderPanel
              result={cycleResult}
              vm={vm}
              onChangeT3={setT3_K}
              onChangeRp={setRp}
            />
            <ComponentInspector
              selectedComponent={selectedComponent}
              result={cycleResult}
              vm={vm}
            />
          </div>
        </aside>
      )}

      {/* Bottom Floating Energy-Flow & KPI Telemetry Dock */}
      {!showcaseMode && !showOverlaySheet && (
        <footer className="bottom-dock liquid-glass" aria-label={t.results.title}>
          <div className="dock-left-flow">
            <div className="dock-flow-track" role="group" aria-label={t.components.selectedTitle}>
              {ENERGY_FLOW_ORDER.map((id, idx) => {
                const meta = componentMetaMap[id];
                const active = selectedComponent === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    className={`flow-step-chip ${active ? 'flow-step-active' : ''}`}
                    onClick={() => handleSelectComponentDock(id)}
                  >
                    <span className="flow-step-num">{idx + 1}</span>
                    <span className="flow-step-name">{t.components[id].name}</span>
                    {meta && (
                      <span className="flow-step-states">
                        {meta.inletStateId}-{meta.outletStateId}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="dock-disclaimer">{t.disclaimer}</p>
          </div>

          <div className="dock-right-kpi">
            <KpiStripCards vm={vm} />
          </div>
        </footer>
      )}

      {/* Spacious Centered Overlay Workspace Sheet for T-s Diagram, Results, Laws & Calculations */}
      {showOverlaySheet && (
        <main className="workspace-overlay-backdrop" aria-label={t.nav[activeSection]}>
          <div className="workspace-overlay-sheet liquid-glass">
            <div className="overlay-sheet-header">
              <div className="overlay-sheet-title-group">
                <h1 className="overlay-sheet-title">{t.nav[activeSection]}</h1>
                <span className="overlay-sheet-sub">
                  {t.components[selectedComponent].name}
                </span>
              </div>
              <button
                type="button"
                className="overlay-close-btn"
                onClick={() => setActiveSection('plant')}
                aria-label={t.animation.backToOverview}
              >
                <IconClose />
                <span>{t.animation.backToOverview}</span>
              </button>
            </div>
            <div className="overlay-sheet-body">{renderOverlayContent()}</div>
          </div>
        </main>
      )}

      {/* Mobile Slide-Up Bottom Sheet Inspector & Bottom Tab Bar (<= 768px) */}
      {!showcaseMode && (
        <>
          <aside
            className={`mobile-bottom-sheet liquid-glass ${sheetExpanded ? 'mobile-bottom-sheet-expanded' : ''}`}
            aria-label={t.components.selectedTitle}
          >
            <button
              type="button"
              className="bottom-sheet-handle"
              onClick={() => setSheetExpanded((prev) => !prev)}
              aria-expanded={sheetExpanded}
              aria-label={t.components.selectedTitle}
            >
              <span className="sheet-grabber" />
              <div className="sheet-handle-row">
                <span className="sheet-title">
                  {t.nav[activeSection]} — {t.components[selectedComponent].name}
                </span>
                <span className="sheet-kpi-pill">
                  {vm.summary.netPowerMW} MW · {vm.summary.ccEfficiencyPct}%
                </span>
              </div>
            </button>
            <div className="mobile-sheet-scroll">
              <div
                className="mobile-equip-rail"
                role="group"
                aria-label={t.components.selectedTitle}
              >
                {ENERGY_FLOW_ORDER.map((id, idx) => {
                  const active = selectedComponent === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      className={`mobile-equip-chip ${active ? 'mobile-equip-chip-active' : ''}`}
                      onClick={() => handleSelectComponentDock(id)}
                    >
                      <span className="flow-step-num">{idx + 1}</span>
                      <span>{t.components[id].name}</span>
                    </button>
                  );
                })}
              </div>
              <SliderPanel
                result={cycleResult}
                vm={vm}
                onChangeT3={setT3_K}
                onChangeRp={setRp}
              />
              <ComponentInspector
                selectedComponent={selectedComponent}
                result={cycleResult}
                vm={vm}
              />
            </div>
          </aside>

          <nav className="mobile-bottom-nav liquid-glass" aria-label={t.nav.ariaLabel}>
            {mobileTabs.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`mobile-nav-btn ${isActive ? 'mobile-nav-btn-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => handleSelectSection(item.id)}
                >
                  <span className="mobile-nav-icon">{item.icon}</span>
                  <span className="mobile-nav-label">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </>
      )}
    </div>
  );
};

export default App;
