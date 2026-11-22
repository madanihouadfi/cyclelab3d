---
name: CycleLab 3D
description: Interactive 3D Combined Cycle Power Plant Simulator & Thermodynamic Telemetry Interface
colors:
  primary: "#2dd4bf"
  primary-ink: "#042f2a"
  primary-light-theme: "#0f766e"
  obsidian-graphite: "#07090d"
  slate-glass: "#12151b"
  slate-raised: "#1c2025"
  chalk-white: "#f1f5f9"
  steel-muted: "#9aa3ad"
  daylight-paper: "#eef1f4"
  daylight-ink: "#111827"
  thermal-cold: "#38bdf8"
  thermal-warm: "#34d399"
  thermal-hot: "#fb923c"
  thermal-peak: "#ef4444"
  warning-amber: "#fde68a"
  danger-crimson: "#fecaca"
typography:
  display:
    fontFamily: "Instrument Serif, Georgia, serif"
    fontSize: "1.65rem"
    fontWeight: 400
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.1rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 800
    lineHeight: 1.3
    letterSpacing: "0.03em"
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 500
    lineHeight: 1.45
  label:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.72rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.08em"
rounded:
  sm: "6px"
  md: "13px"
  lg: "18px"
  xl: "20px"
  pill: "999px"
spacing:
  xs: "0.38rem"
  sm: "0.65rem"
  md: "0.85rem"
  lg: "1.0rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.pill}"
    padding: "0.4rem 0.88rem"
  viewport-icon-btn:
    backgroundColor: "{colors.slate-glass}"
    textColor: "{colors.chalk-white}"
    rounded: "{rounded.pill}"
    size: "38px"
  equip-chip:
    backgroundColor: "{colors.slate-raised}"
    textColor: "{colors.steel-muted}"
    rounded: "{rounded.pill}"
    padding: "0.3rem 0.72rem"
  equip-chip-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.pill}"
    padding: "0.3rem 0.72rem"
  kpi-card:
    backgroundColor: "{colors.slate-glass}"
    textColor: "{colors.chalk-white}"
    rounded: "{rounded.lg}"
    padding: "0.72rem 0.85rem"
---

# Design System: CycleLab 3D

## Overview

**Creative North Star: "The Turbomachinery Control Room"**

CycleLab 3D pairs an interactive, open-front cutaway 3D power-plant stage with the calm, high-contrast telemetry of a modern gas-and-steam turbine control room. Rather than burying the 3D turbomachinery behind opaque dashboards, the interface floats translucent liquid-glass panels (`backdrop-filter: blur(22px) saturate(180%)`) with mask-composited specular rims over an obsidian-graphite void, allowing the spinning multi-stage rotors, glowing combustor flame core, and HRSG tube banks to command visual authority.

Every visual signal in the system is subordinate to thermodynamic truth. Color is never used as random decoration: teal (`#2dd4bf`) is reserved strictly for active user selection and synchronous shaft keyways, while the 4-stop thermal ramp (`#38bdf8 → #34d399 → #fb923c → #ef4444`) encodes real Kelvin temperatures (`288.15 K` to `1700 K`) across both the 3D WebGL shaders and the 2D HUD legends. Both Dark Graphite and Daylight Paper themes enforce WCAG AA (`>= 4.5:1`) contrast across every numeric readout, formula card, and $T\text{–}s$ diagram label.

**Key Characteristics:**
- **Specular Liquid-Glass HUD:** Translucent dark slate containers with `1.2px` mask-composited top/bottom specular rims and subtle SVG fractal-noise film grain (`.page-grain`).
- **Open-Front Cutaway Turbomachinery:** 3D equipment casings use longitudinal section cutaways (`phiStart = Math.PI * 0.52, phiLength = Math.PI * 0.96`) exposing multi-stage spinning airfoil rotors, orange inner HP/IP shells, copper crossover ducts, and recessed turbine-hall floor pits.
- **Tabular SI Telemetry:** All temperatures (`K` and `°C`), pressures (`kPa`), enthalpies (`kJ/kg`), entropies (`kJ/(kg·K)`), and power outputs (`MW`) render in `JetBrains Mono` with `font-variant-numeric: tabular-nums` so digits never jitter while dragging sliders.
- **Dual-Theme WCAG AA Precision:** Instant switch between Obsidian Graphite (`[data-theme='dark']`) for studio inspection and Daylight Paper (`[data-theme='light']`) for bright classroom projection.

## Colors

The palette contrasts a deep, low-reflectance obsidian-slate control room chassis against a single high-visibility Turbomachinery Teal interactive accent and a physically grounded 4-stop Kelvin thermal ramp.

### Primary
- **Turbomachinery Teal** (`#2dd4bf` in dark mode / **Deep Viridian** `#0f766e` in light mode): The single interactive voice for active view-mode pills, selected equipment chips, slider thumbs, 3D selection ground rings, and `:focus-visible` outlines. Paired with **Abyssal Teal Ink** (`#042f2a`) for high-contrast text on active pills.

### Secondary
- **4-Stop Kelvin Thermal Ramp** (`#38bdf8` Cold Sky `288 K` → `#34d399` Warm Emerald `754 K` → `#fb923c` Hot Amber `1234 K` → `#ef4444` Peak Flame Crimson `1700 K`): Shared identically between the Three.js `temperatureToHexColor()` vertex/casing shader and the CSS `.temp-gradient-bar` HUD legend.

### Tertiary
- **Industrial Piping Service Palette:**
  - **Intake Air Sky** (`#38bdf8`): Compressor air intake and filter house flow.
  - **Flue Gas Crimson** (`#ef4444`): Combustor to Gas Turbine and HRSG exhaust path.
  - **Superheated Steam Orange** (`#f97316`): HRSG superheater header to Steam Turbine HP chest.
  - **Condensate Feedwater Blue** (`#2563eb`): Condenser hotwell to Feedwater Pump and Economizer.
- **Pinch & Plausibility Alerts:** **Amber Warning** (`#fde68a` on `#3b2506`) and **Crimson Pinch Violation** (`#fecaca` on `#3f1116`).

### Neutral
- **Obsidian Graphite** (`#07090d`): Primary page background and 3D viewport studio void.
- **Slate Glass** (`#12151b` / `rgba(24, 28, 36, 0.84)`): Floating sidebar, topbar, 3D scene card, KPI cards, and right-hand inspector panels.
- **Raised Slate** (`#1c2025`): Inactive equipment chips, segmented control tracks, and formula callout boxes.
- **Chalk White** (`#f1f5f9`) & **Muted Steel** (`#9aa3ad`): Primary and secondary typography in dark mode (`>= 7.2:1` contrast).
- **Daylight Paper** (`#eef1f4`) & **Daylight Ink** (`#111827`): Light-mode canvas and typography for classroom projectors.

### Named Rules
**The One Interactive Accent Rule.** Turbomachinery Teal (`#2dd4bf` / `#0f766e`) is the only interactive UI accent color. Never introduce secondary decorative brand hues on buttons, tabs, or cards; all other colors in the viewport strictly encode thermodynamic temperature or fluid service type.

**The Cutaway Material Preservation Rule.** Selecting a 3D component highlights its ground ring and callout pill in Turbomachinery Teal and adds a subtle emissive rim, but must **never** overwrite the multi-material cutaway colors (sand outer hood `#e3bc9a`, orange inner HP/IP shell `#f97316`, copper crossover duct `#d4a383`, and silver-amber rotor blades).

## Typography

**Display Font:** `Instrument Serif` (with `Georgia, serif` fallback)
**Body Font:** `Inter` (with `-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', sans-serif` fallback)
**Label/Mono Font:** `JetBrains Mono` (with `ui-monospace, SFMono-Regular, Menlo, monospace` fallback)

**Character:** Precision engineering clarity (`Inter` + `JetBrains Mono`) elevated by editorial academic authority (`Instrument Serif` for section titles and thermodynamic law headers).

### Hierarchy
- **Display** (`400`, `1.65rem`, `line-height: 1.15`, `letter-spacing: -0.02em`): Workspace section headers and primary modal titles.
- **Headline** (`700`, `1.1rem`, `line-height: 1.25`, `letter-spacing: -0.01em`): Inspector component headers and governing law titles.
- **Title** (`800`, `0.95rem`, `line-height: 1.3`, `letter-spacing: 0.03em`): Brand wordmark (`CYCLELAB 3D`) and panel sub-headers.
- **Body** (`500`, `0.85rem`, `line-height: 1.45`, `max-width: 68ch`): Physical explanations, component descriptions, and educational notes.
- **Label / Telemetry** (`600–700`, `0.68rem–1.24rem`, `letter-spacing: 0.08em`, `font-variant-numeric: tabular-nums`): KPI card readouts, state-point badges (`1→2`), slider values, and live substituted equations.

### Named Rules
**The Tabular SI Rule.** Every numerical readout, slider value, state-point table cell, and KPI metric must use `var(--font-mono)` with `font-variant-numeric: tabular-nums` and explicit SI unit suffixes (`K`, `kPa`, `kJ/kg`, `kJ/(kg·K)`, `MW`).

## Layout

CycleLab 3D uses a **3-Column Floating Architectural Grid** (`.app-shell`) on desktop (`grid-template-columns: 238px minmax(0, 1fr) 368px`, `gap: 0.85rem`, `padding: 0.85rem`):
1. **Left Column (`238px`):** Persistent `.sidebar-panel` housing the brand emblem, 6 workspace navigation items (`Plant`, `Parameters`, `Laws`, `Calculations`, `T–s Diagram`, `Results`), and the bilingual educational disclaimer.
2. **Center Stage (`minmax(0, 1fr)`):** Top breadcrumb/control bar (`.topbar-panel`), primary workspace card (`.scene-card` with `365px`-tall `.canvas-wrapper` and `.scene-footer-bar`), and the 5-column KPI strip (`.kpi-strip-row`, `grid-template-columns: repeat(5, minmax(0, 1fr))`). In Showcase Mode (`.app-shell-showcase`), the sidebar and inspector collapse so the 3D viewport expands to `calc(100vh - 155px)`.
3. **Right Column (`368px`):** Contextual `.side-panel` stacking live operating sliders (`T3` and `rp`) above the selected component's governing laws, live numerical substitutions, and inlet/outlet state table.
4. **Responsive Breakpoints:**
   - `<= 1200px`: Collapses to 2 columns (`210px minmax(0, 1fr)`), moving the inspector below the main stage.
   - `<= 768px` (Mobile): Single-column layout with a fixed bottom navigation bar and swipeable bottom sheet for the inspector; `.canvas-wrapper` adapts to `min(280px, 42vh)` with non-overlapping top view-mode pills.

## Elevation & Depth

Depth is achieved through **Liquid-Glass Tonal Layering and Specular Rim Masking** rather than heavy drop-shadow stacks. Panels float above the `#07090d` page canvas using translucent gradients (`linear-gradient(180deg, rgba(24, 28, 36, 0.84) 0%, rgba(14, 17, 23, 0.92) 100%)`), `backdrop-filter: blur(22px) saturate(180%)`, and a `::before` pseudo-element that composites a `1.2px` vertical specular highlight along the top and bottom edges.

### Shadow Vocabulary
- **Panel Elevation** (`--shadow-panel: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 18px 42px rgba(0, 0, 0, 0.52)`): Primary floating cards (`.sidebar-panel`, `.scene-card`, `.kpi-strip-card`, `.side-panel`).
- **Viewport Tool Pill** (`box-shadow: 0 6px 18px rgba(0, 0, 0, 0.38)`): Floating circular HUD buttons and the top-center view-mode switcher inside the 3D canvas.
- **Viewport Recessed Stage** (`box-shadow: inset 0 0 36px rgba(0, 0, 0, 0.55)`): Inner vignette framing the 3D WebGL canvas.

## Shapes

- **Outer Architectural Cards:** `20px` border radius (`.sidebar-panel`, `.scene-card`, `.side-panel`).
- **Inner Canvas & KPI Cards:** `15px` radius on `.canvas-wrapper`; `18px` radius on `.kpi-strip-card`; `16px` radius on `.viewport-settings-popover`.
- **Interactive Controls & Tags:** Full pill geometry (`999px` radius) for `.round-icon-btn` (`38px × 38px`), `.view-modes-pill`, `.equip-chip`, and `.scene-tag`.
- **3D Equipment Silhouette Language:** Orthogonal `90°` piping with `0.24–0.28` radius bezier elbows, flanged expansion collars, and open-front longitudinal lathe cutaways (`172°` rear shell arc) that expose internal rotating blade rows.

## Components

### Buttons (`round-icon-btn` & `back-overview-btn`)
- **Shape:** Circular `38px × 38px` pill (`border-radius: 999px`) for viewport tools; horizontal pill (`padding: 0.4rem 0.88rem`) for primary action pills.
- **Default / Active:** Translucent glass (`var(--viewport-btn-bg)`) with `1px solid var(--viewport-btn-border)`; active state fills with Turbomachinery Teal (`var(--accent)`) and Abyssal Teal Ink (`var(--accent-ink)`).
- **Hover / Focus:** Scales to `1.05` with `--accent` border on hover; displays a crisp `2px solid var(--accent)` outline with `2px` offset on `:focus-visible`.

### Chips (`equip-chip` & `scene-tag`)
- **Style:** Pill-shaped selector buttons in `.component-selector-bar` showing the component name and its thermodynamic state-point transition badge (e.g., `Compressor 1→2`, `Steam Turbine 8→9`).
- **State:** Unselected uses `var(--panel-2)` and `var(--text-muted)`; selected (`aria-pressed="true"`) uses `var(--accent)` background with bold `var(--accent-ink)` text.

### Cards / Containers (`scene-card` & `kpi-strip-card`)
- **Corner Style:** `20px` outer card radius, `18px` KPI card radius.
- **Background:** `var(--panel)` with `.liquid-glass` specular rim mask.
- **Highlight Variant:** `.kpi-strip-highlight` adds a `1px solid var(--accent)` border and radial teal glow (`rgba(45, 212, 191, 0.16)`) for Net Combined Cycle Efficiency (`η_CC`).

### Inputs / Sliders (`SliderPanel`)
- **Style:** Custom range tracks with live `JetBrains Mono` K / °C and pressure-ratio badges; invalid HRSG pinch-point states (`ΔT_pinch < 15 K`) immediately trigger a high-contrast danger banner.

### Signature Component: Interactive 3D Cutaway Viewport (`PlantScene3D`)
- Combines a Three.js `RoomEnvironment` PBR stage, synchronous rotating shaft (`3000 rpm`), open-front longitudinal turbomachinery cutaways, instanced phase-encoded flow cones, top-center `Realistic / X-ray / Temperature` mode switcher, auto-hiding orbit hint, and a WebGL fallback schematic so the simulator remains functional even on machines without hardware acceleration.

## Do's and Don'ts

### Do:
- **Do** keep the 4-stop temperature gradient in `.temp-gradient-bar` (`#38bdf8 0%, #34d399 33%, #fb923c 67%, #ef4444 100%`) strictly synchronized with `temperatureToHexColor()` in `src/scene/animationParams.ts`.
- **Do** preserve distinct cutaway component materials (tan outer hood, orange inner HP/IP shell, copper U-bend crossover pipe, white control valves, silver-amber rotor discs) when an equipment item is selected in `Realistic` mode.
- **Do** include visible `:focus-visible` outlines (`2px solid var(--accent)`) and keyboard dismissal (`Escape` key) on all viewport popovers and focused camera states.
- **Do** merge static 3D geometry by material using `mergeStaticParts()` so the entire plant renders in under 150 WebGL draw calls.

### Don't:
- **Don't** hard-code numerical thermodynamic values or untranslated strings in UI components; all numbers must come from `src/physics/` and all text from `src/i18n/en.json` and `src/i18n/fr.json`.
- **Don't** render full `360°` opaque outer cylinders or front-facing bolt rings over cutaway turbomachinery in `Realistic` mode—keep the front `+Z` cutaway window unobstructed so spinning blades are clearly visible.
- **Don't** leave `CanvasErrorBoundary` returning an empty `null` box if WebGL fails; always provide an interactive component fallback.
