# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary:** Graduate and undergraduate mechanical/thermal engineering students studying power plant thermodynamics, gas-vapor combined cycles, and rotating turbomachinery.
- **Secondary:** Practicing mechanical and thermal engineers who need a rapid, browser-based order-of-magnitude verification tool for combined cycle state points, HRSG pinch-point behavior, and component-level energy balances.
- **Role:** Visitor-only (`read-only` exploration — no accounts, logins, or personal data collection).

## Product Purpose

**CycleLab 3D** is an interactive 3D web simulator of a single-shaft Combined Cycle Gas Turbine (CCGT) power plant coupling a **Brayton gas topping cycle** (state points `1–5`) with a **Rankine steam bottoming cycle** (state points `6–9`) through a single-pressure **Heat Recovery Steam Generator (HRSG)**.

It bridges spatial 3D equipment inspection with rigorous textbook thermodynamics: users orbit and inspect the 8 plant components, toggle cutaway/X-ray/temperature rendering modes, adjust operating sliders (`T3` turbine inlet temperature and `rp` compressor pressure ratio), and immediately observe how the 10 governing thermodynamic laws, live numerical substitutions, and interactive $T\text{–}s$ diagram respond in real time.

## Positioning

Unlike static textbook diagrams that hide spatial plant layout, or 3D industrial animations that lack real physics, CycleLab 3D couples an interactive 3D single-shaft CCGT plant directly to a unit-tested SI thermodynamic solver (`iapws-if97` steam tables + gas-side solver with `< 0.1%` First-Law energy closure) entirely in the browser with zero backend and instant deep-link sharing.

## Operating Context

- Used during engineering coursework, lecture demonstrations, self-study, and thermal engineering design reviews.
- Users switch seamlessly between **English (`EN`)** and **French (`FR`)** terminology (`Turbine à gaz (TAG)`, `Turbine à vapeur (TAV)`, `Chaudière de récupération (CRV / HRSG)`, `Pincement`, `PCI`).
- Deep-link URL query parameters (`?lang=`, `?theme=`, `?view=`, `?section=`, `?focus=`, `?quality=`) allow instructors and engineers to share exact plant configurations, view modes, and focused equipment states.
- Runs on desktop browsers and mobile viewports (with bottom tab bar and responsive bottom sheet).

## Capabilities and Constraints

- **8 Core Plant Components (Single-Shaft Train + Auxiliary Bay):**
  - Main single-shaft line: Steam Turbine (`steamTurbine`) – Generator (`generator`) – Compressor (`compressor`) – Combustor (`combustor`) – Gas Turbine (`gasTurbine`) → Axial Exhaust Diffuser → HRSG (`hrsg`).
  - Auxiliary bay: Surface Condenser (`condenser`) and Feedwater Pump (`pump`).
- **10 Governing Laws:** First Law (steady flow), Second Law & isentropic efficiency ($\eta_t, \eta_c, \eta_p$), Ideal Gas relations, Isentropic $p\text{–}T$ relations, Air-Standard Brayton efficiency, Rankine cycle efficiency, HRSG energy balance & pinch point ($\Delta T_{\text{pinch}} \ge 15\text{ K}$), Combustion heat input ($\dot{Q}_{\text{in}} = \dot{m}_f \cdot \text{LHV} \cdot \eta_{\text{comb}}$), Combined Cycle thermal efficiency ($\eta_{\text{CC}}$), and Conservation of Mass (continuity with explicit fuel-to-air mass ratio).
- **SI Units Only:** Temperature in `K`, pressure in `kPa`, specific enthalpy in `kJ/kg`, specific entropy in `kJ/(kg·K)`, power in `MW`.
- **Strict Separation of Physics and UI:** Every displayed number must come from the tested physics engine (`src/thermo/` / `src/physics/`); no hard-coded numerical results or untranslated strings in UI components.
- **Physical Plausibility Guards:** Pinch-point violations ($\Delta T_{\text{pinch}} < 15\text{ K}$), temperature crossings in the HRSG, or non-physical states must trigger clear engineering error alerts rather than displaying invalid numbers.
- **100% Client-Side & Procedural 3D:** Vite + TypeScript + React + Three.js (`@react-three/fiber` / `@react-three/drei`). Zero backend, zero database, zero secrets, and procedural 3D geometry only (no unlicensed external 3D model downloads).

## Brand Commitments

- **Required Educational Disclaimer:** Always preserve the explicit bilingual notice:
  - **EN:** *"Simplified educational model, not for plant design."*
  - **FR:** *"Modèle pédagogique simplifié, non destiné au dimensionnement industriel."*
- **Binding 3D Turbomachinery & Cutaway Visual References:**
  - The user-provided industrial steam turbine and power plant cutaway/X-ray references are binding visual references for 3D equipment fidelity:
    1. **Multi-casing longitudinal cutaway:** High-pressure (HP), intermediate-pressure (IP), and low-pressure (LP) turbine casings in longitudinal upper-half section view, exposing multi-stage bladed rotor discs along a continuous shaft, inner/outer warm-toned and metallic casings, pedestals, and a prominent overhead U-bend crossover pipe connecting the IP and LP sections.
    2. **Translucent X-ray ghosted casing view:** Concrete turbine hall floor with recessed condenser/extraction bays below grade, translucent ghosted outer turbine casings revealing the internal multi-stage rotor train, shaft couplings, and red/industrial under-floor extraction piping.
    3. **Detailed metallic cutaway & extraction manifolds:** Exposed dense silver rotor blade rows inside a sectioned outer hood, warm copper/bronze overhead crossover duct with flanged joints, and white/metallic control valves and extraction manifolds flanking the casing.

## Evidence on Hand

- Verified TypeScript thermodynamic solver and `iapws-if97` (`2.8.0`) steam property integration validated against textbook worked examples (`< 0.1%` First-Law energy balance closure; documented in `docs/AUDIT.md`).
- Full bilingual dictionaries (`en` and `fr`) with verified French thermal engineering terminology.
- No customer testimonials, commercial pricing, or industrial certification claims exist and none must ever be fabricated.

## Product Principles

1. **Thermodynamic Honesty First:** Every number, curve, and state point on screen is computed live from first-principles SI equations and verified steam tables—never mocked or approximated for visual convenience.
2. **Spatial-to-Mathematical Connection:** Inspecting a physical 3D component (rotor stages, casings, crossover ducts, tube banks) immediately reveals the exact governing equations and live state-point properties at its inlet and outlet.
3. **Industrial Turbomachinery Authenticity:** 3D equipment geometry reflects real power-plant mechanical engineering—sectioned casings, multi-stage bladed rotors, overhead crossover piping, and X-ray internal visibility—within fast procedural browser rendering budgets.
4. **Bilingual Engineering Precision:** English and French interfaces use authentic academic and industrial thermal engineering terminology without hardcoded strings.

## Accessibility & Inclusion

- **WCAG AA Compliance:** Both Dark Graphite and Light themes must maintain at least `4.5:1` text contrast ratio across all panels, KPI cards, and $T\text{–}s$ diagram labels.
- **Motion & Interaction:** Animation controls allow pausing flow animations, and keyboard/screen-reader basics are preserved across all workspace tabs and sliders.
