# Capella reference audit: In-Flight Entertainment System

The reference comes from the bundled Capella 7.1.0 `In-Flight Entertainment System.capella` and `.aird` files under `D:\Software\Capella\samples\In-Flight Entertainment System-1`.

## Representations in the sample

The `.aird` file contains 119 representation descriptors: OA 12, SA 35, LA 32, PA 39, and EPBS 1. The four requested layers therefore contain **118 distinct views**. Their prefixes and counts are:

| Layer | Representation prefixes (count) |
| --- | --- |
| OA | OAIB 3, OAB 2, OPD 2, OES 1, OEBD 1, OABD 1, OCB 1, MSM 1 |
| SA | SDFB 9, SFCD 5, ES 3, FS 3, SAB 3, MSM 2, SFBD 2, CM 2, CC 2, CDB 1, SC 1, MCB 1, one without a prefix |
| LA | LDFB 10, LAB 6, LFCD 5, FS 3, ES 3, MSM 2, CDB 1, LCBD 1, LFBD 1 |
| PA | PDFB 12, PFCD 9, PAB 9, PCBD 2, PPD 2, CDB 1, CDI 1, PFBD 1, two without a prefix |

The existing `seedIFEProject` creates 18 editable architecture diagrams and only an approximate subset of the sample elements and links. It must not be presented as an exact import of the 118 views. The seed deletes the project's current model content before inserting its data, so it must not be run on a user's working project.

### OEBD versus OAB: Aircraft and Cabin Crew

In the `.capella` model, `Crew` is an operational entity and `Cabin Crew` is an operational actor contained by `Crew`. `Aircraft` is a separate operational entity. The `.aird` representation `[OEBD] Operational Entities and Actors` references neither of the two `CommunicationMean` objects. `[OAB] All Operational Activities and Entities` references both. Those means connect `Crew` → `Aircraft` and `Ground Operator` → `Aircraft`; the sample does not define a direct `Cabin Crew` → `Aircraft` communication mean. Capella's model rules allow an entity/actor communication mean in OAB, so a user may create such a new link there. In OEBD, Capella draws hierarchy connectors from `Cabin Crew` and `Pilot` toward their parent `Crew`. They represent containment in the model, not a `CommunicationMean`. The frontend now draws these connectors and maps a child-to-parent handle gesture to a parent change, after confirmation.

`[OABD] All Activities` likewise visualizes the activity hierarchy. In the sample, `Watch Movie`, `Listen to Audio`, `Browse the Internet`, `Play Games`, and `Watch Moving Map` are children of `Use Entertainment Services`. A new `Operational Activity 1` becomes another child by setting its parent to `Use Entertainment Services`; an `OAIB` diagram is the place to model a `FunctionalExchange` between activities. This distinction is also described in the [Capella OABD/OAIB discussion](https://forum.mbse-capella.org/t/oabd-and-oaib-interaction-issues/4896).

Capella stores operational entities and actors as the same `oa:Entity` metaclass, distinguished by its `actor` attribute. The sample has `Ground Operator` with `actor=true` as the source of a communication mean. A blanket rule forbidding all actor-to-actor links is therefore not a sound model rule; the editor now decides by the relation type and active diagram. OA actor-to-actor communication means are available in OAB; component exchanges between actors use the corresponding architecture diagram and layer rule. Composition/generalization remains disallowed for these actors.

An existing communication mean may also be projected into an OCB view (as described in the [Capella forum](https://forum.mbse-capella.org/t/the-delete-from-diagram-command-about-the-communicationmean-between-the-ocb-and-oab-diagrams/7040)). The frontend now distinguishes relationships creatable in a diagram from relationships visible there: OCB can show a communication mean created in OAB without offering OCB as a creation surface for it.

## Semantic relationships found in `.capella`

| Relationship | Instances | Endpoints in the sample | Current editor status |
| --- | ---: | --- | --- |
| FunctionalExchange | 272 | 23 activity→activity; 249 FunctionOutputPort→FunctionInputPort | OAB creates activity interactions. SAB, LAB, and PAB create exchanges from output to input ports. |
| ComponentExchange | 23 | ComponentPort→ComponentPort | Architecture Blank creates exchanges between owned component ports. |
| CommunicationMean | 2 | Entity (`Crew`)→Entity (`Aircraft`) and Actor (`Ground Operator`)→Entity (`Aircraft`) | Editable type and OA rule added. |
| PhysicalLink | 21 | physical ports/links | Architecture Blank creates links between owned physical ports. |
| PartDeploymentLink | 22 | part deployment | PAB shows one occurrence per displayed deployment and can bind a component-exchange endpoint to a specific deployment port. Secondary occurrences derive from deployment records and share their component definition. |

The sample also contains functional chain descriptions, mode/state-machine diagrams, physical path descriptions, multiple scenario kinds, and class diagrams. These are separate semantic editors and must be implemented or adapted before claiming full Capella parity. An architecture canvas that merely displays their labels would not meet the requirement.

Additional `.capella` semantic counts that are still **not** represented as first-class editable relations in the current frontend include: 179 `ComponentFunctionalAllocation`, 143 `FunctionRealization`, 142 `FunctionalExchangeRealization`, 65 `AbstractFunctionAbstractCapabilityInvolvement`, 58 `CapabilityRealizationInvolvement`, 33 `CapabilityInvolvement`, 33 `ComponentRealization`, 31 `FunctionalChainAbstractCapabilityInvolvement`, 23 `CapabilityRealization`, 15 `MissionInvolvement`, and 7 `ScenarioRealization`. The editor supports allocation from component ports to function ports and from physical ports to component ports. A component exchange stores validated references to its allocated functional exchanges. The current editable `Allocation`, `InvolvementLink`, and `Realization` are simplifications of several of these Capella concepts, so full relationship parity remains open.


## Architecture Blank comparison against the installed 7.1.0 viewpoint

The reference inventory comes from the bundled Entertainment `.capella` and `.aird` files and the four `.odesign` definitions in the installed `org.polarsys.capella.core.sirius.analysis` 7.1.0 plugin. The New Arcadia checks run on an isolated PostgreSQL transaction seeded from the editable Entertainment example. They exercise one editable view per layer. The reference has 20 corresponding views across the four layers.

| View | Reference representations and filters | Passed on the New Arcadia fixture | Remaining differences observed in the viewpoint |
| --- | --- | --- | --- |
| OAB | 2 representations, 23 filters | Communication Mean, activity allocation, branch graph projection, explicit scenario message references, persistent view filters | Full state-machine transitions and constraint evaluation, exchange-item label, sequencing, title and overlap filters |
| SAB | 3 representations, 34 filters | Function allocation, Component Exchange, branching graph projection, explicit scenario message references, persistent view filters | Actor insertion variants, state-machine semantics, collapse and realization filters, grouped exchange and physical-path overlays |
| LAB | 6 representations, 38 filters | Provided Interface, function allocation, branching graph projection, explicit scenario message references, persistent view filters | Monopart/multipart insertion, native reconnection tools for component exchange, calculated-exchange filters and Capella interface generation conventions |
| PAB | 9 representations, 47 filters | Physical Link, function allocation, independent behavior parts deployed on two hosts, branching graph projection, explicit scenario message references, persistent view filters | Nested Part semantics, physical path overlays, computed connections and remaining physical-port filters |

New Arcadia now stores AND, OR and ITERATE controls, conditional sequence links, and references to other chains. Architecture views can insert the involved model elements and exchanges and preview control nodes and sequence links on the canvas. Existing linear paths are retained and can initialize the graph editor.

Scenario messages store direct references to exchanges. Existing messages gain a reference when an editor chooses the exchange in the Architecture tools panel. The additive local database change is documented in `drizzle/migrations/scenario_exchange_reference.sql`.

Exchange Items support a mechanism and typed fields with direction and multiplicity. Behavior, Node and Actor Parts store a physical definition reference. Inherited ports are created with each part and can follow addition, removal, direction and description changes on the definition. Component exchanges can generate a provided and required interface populated from conveyed items. Nested instances and the full Capella interface-generation conventions remain open. The project validation checks the supported references and the required SA trace warning. The full Capella rule catalog and severities remain unverified.

Reproduce the fixture checks with `npx tsx --env-file=.env scripts/check-entertainment-architecture.ts`. All inserted test records are rolled back.

## Saved Entertainment views in project 8

All 20 Architecture Blank views were imported and verified after reading them back from the project database. Each check runs the same node and edge builders used by the architecture canvas and compares the diagram title and type, graphical and semantic identifiers, element and relationship labels, containment, edge endpoints, and saved visibility. The check also compares stored node coordinates and dimensions against the extracted layout. The layer totals are 2 OAB, 3 SAB, 6 LAB, and 9 PAB. Importing the same reference again checks the already saved views by reference ID and skips creating duplicates.

Project 8 now uses typed occurrences throughout the 20 imported views. The 44 formerly generic nodes comprise 38 exchange categories, 4 control nodes and 2 physical paths. Of the 186 formerly generic edges, 68 allocate component ports to function ports, 6 allocate physical ports to component ports, and 12 are sequence links. The other edges depict 73 functional chains, 20 exchange categories and 7 physical paths. These projections retain the underlying object's attributes and ordered involvement records separately from their graphical endpoints.

The occurrence migration propagates matching captions, descriptions and supported scalar properties between records with the same model, original metaclass and semantic ID. Distinct graphical captions and layout remain local to each view. The original source record is retained as an import snapshot. Run `npx tsx --env-file=.env scripts/check-entertainment-occurrence-edits.ts 8` for a rolled-back database edit check in every view. The Remote diagnostic equipment SW view has no same-caption peer in the other reference diagrams and is checked for isolation. Model element deletion was exercised through the repository once per saved reference view. Each test removes a selected element, checks that its semantic peers and their layout entries are gone, and rolls back. Run `npx tsx --env-file=.env scripts/check-entertainment-deletion.ts 8`. The same rollback check deletes one semantic relationship in each view with an eligible edge and checks peer IDs and saved edge visibility. The chain graph editor can reorder its own involvement list while preserving the endpoints of sequence links. Structural editing, native chain involvement round trips, routing, filters and full validation still require separate parity tests.

For an existing pre-upgrade database, apply `drizzle/migrations/capella_occurrences.sql` in a transaction, regenerate the JSON and run the importer with `--apply` to attach semantic records before `--verify`. Install the occurrence migration on a fresh database as well to enable shared edits.

On the local Entertainment project, reproduce the saved-view comparison with PowerShell.

```powershell
$sample = 'D:\Software\Capella\samples\In-Flight Entertainment System-1'
$reference = Join-Path $env:TEMP 'arcadia-capella-entertainment.json'
python scripts/extract-entertainment-representations.py $sample $reference
npx tsx --env-file=.env scripts/import-entertainment-representations.ts $reference 8 --verify
```

Use `--apply` to persist the import in an existing project. With `--verify`, any trial insertions are rolled back.

## Original editable fixture comparison

This comparison resolves each listed Sirius node and edge to its semantic target in the installed reference. Counts include saved representations, including graphical elements hidden by viewpoint filters. The editable fixture supplies a same-layer diagnostic when a reference view has no counterpart. Matching labels alone cannot establish semantic or behavioral parity.

The PostgreSQL fixture additionally checks Mode/State context insertion and Constraint Link endpoint rules in each layer. Its PAB checks definition-port creation, propagation of direction and description, and deletion across two behavior parts.

To reproduce the inventory check, capture the fixture with `npx tsx --env-file=.env scripts/check-entertainment-architecture.ts --snapshot` and pass the JSON and the Capella sample directory to `scripts/compare-entertainment-representations.py`. Each missing or different reference inventory causes a failing exit status.

| Capella representation | Saved nodes / edges | Fixture nodes / edges | Matching node / edge labels | Result |
| --- | ---: | ---: | ---: | --- |
| [LAB] IFE System - All Components, CEs | 47 / 12 | 26 / 15 | 1 / 0 | Reference view missing | Pass | Pass (Part) |
| [LAB] [BUILD] Template | 70 / 0 | 26 / 15 | 1 / 0 | Reference view missing | Pass | Pass (Part) |
| [LAB] [BUILD] All Components, Functions, CEs, FEs | 266 / 147 | 26 / 15 | 1 / 0 | Reference view missing | Pass | Pass (Part) |
| [LAB][CTX] Watch Imposed Video on Cabin Screen FC | 55 / 27 | 26 / 15 | 1 / 0 | Reference view missing | Pass | Pass (Part) |
| [LAB][CTX] Start Playing VOD Movie FC | 35 / 15 | 26 / 15 | 1 / 0 | Reference view missing | Pass | Pass (Part) |
| [LAB][CTX] Broadcast Audio Announcement FC | 40 / 15 | 26 / 15 | 1 / 0 | Reference view missing | Pass | Pass (Part) |
| [OAB] All Operational Activities and Entities | 31 / 25 | 9 / 7 | 8 / 2 | Reference view missing | Pass | Pass (OperationalActivity) |
| [OAB] High-Level Expected Activities | 13 / 0 | 9 / 7 | 4 / 0 | Reference view missing | Pass | Pass (OperationalActivity) |
| [PAB] Implementation and Behaviour Components | 100 / 29 | 24 / 15 | 0 / 0 | Reference view missing | Pass | Pass (Part) |
| [PAB] Focus on Network Setup, Configuration and Tests | 36 / 12 | 24 / 15 | 0 / 0 | Reference view missing | Pass | Pass (Part) |
| [PAB] [BUILD] All PCs, PFs, FEs | 346 / 140 | 24 / 15 | 0 / 0 | Reference view missing | Pass | Pass (Part) |
| [PAB] [BUILD] Template | 151 / 7 | 24 / 15 | 0 / 0 | Reference view missing | Pass | Pass (Part) |
| [PAB] [CTX] Watch Imposed Video on Cabin Screen FC | 99 / 38 | 24 / 15 | 0 / 0 | Reference view missing | Pass | Pass (Part) |
| [PAB] [CTX] Start Playing VOD Movie FC | 88 / 36 | 24 / 15 | 0 / 0 | Reference view missing | Pass | Pass (Part) |
| [PAB] Focus on SVDU Audio Video Playing | 39 / 13 | 24 / 15 | 0 / 0 | Reference view missing | Pass | Pass (Part) |
| [PAB] Focus on Network Transport | 31 / 14 | 24 / 15 | 0 / 0 | Reference view missing | Pass | Pass (Part) |
| [PAB] Remote diagnostic equipment SW | 32 / 26 | 24 / 15 | 0 / 0 | Reference view missing | Pass | Pass (Part) |
| [SAB] High Level System Overview | 121 / 28 | 19 / 11 | 2 / 0 | Reference view missing | Pass | Pass (SystemFunction) |
| [SAB] Top Level System Overview | 99 / 26 | 19 / 11 | 2 / 0 | Reference view missing | Pass | Pass (Part) |
| [SAB] High Level System Overview with some FCs | 125 / 37 | 19 / 11 | 2 / 0 | Reference view missing | Pass | Pass (SystemFunction) |

The original editable fixture contained four seed views and did not include any of the 20 named reference views. The saved views in project 8 are verified by the import check above.

## Architecture Blank representations in the Capella sample

The production-build Chrome check passed for each view listed below (2 OAB, 3 SAB, 6 LAB and 9 PAB). It opens each saved diagram and compares the identities of the nodes and edges present in the canvas DOM with the expected visible occurrences. The separate import check compares the stored representations with the installed Capella sample. The browser check does not compare pixels or exercise the editing tools.

Chrome opened each view on a disposable project database, renamed one displayed node inline, reopened the view, deleted it from the model, reopened it again, and checked that its semantic peers had been removed. All 20 passed in the same run. A separate rendering test checked visible node/edge identities and finite SVG polylines. The import retained 491 manual and 156 rectilinear GMF routes. These checks do not compare exact anchor or label coordinates.

A separate Capella 7.1 workbench opened each of the 20 Sirius diagram editors using a temporary workspace and a copy of the bundled project. With each editor open, the test renamed a represented semantic element through a recording command, undid the rename, executed Capella's DeleteStructureCommand, verified detachment, undid deletion and verified restoration. The tests selected an element independently in each application. They did not compare the effects of deleting the same semantic ID across applications or drive Capella menu gestures.

The reconnection integration test exercises functional exchanges, component exchanges and physical links on the imported model, checks the new endpoint on every peer occurrence, and rejects a stale edit. Imported chain records supply involvement and guard data to the graph editor. Complete interactive equivalence for reconnection, all Sirius filters, coordinate routing, chain persistence and Capella validation severities remains unverified.

The typed unused-port filters use the attached edge's metaclass as in Capella's Sirius service `isNodeWithoutEdge`. A port allocation does not count as a functional or component exchange. The validation checks now include `DCOM_20` (exchange on a decomposed function/activity) and `DCOM_23` (same function/activity at both ends), both with the ERROR severity from the installed FA validation plugin. Detection uses the current model's represented ownership and semantic identities. These are additional covered constraints, not a catalog-wide validation comparison.

The importer now follows native chain references recursively, including functions, exchanges, ports and nested chains absent from the saved canvases. Project 8 resolves all 11 chain graphs (10 displayed chain nodes and the nested Broadcast VOD Movie chain). The chain-members check reorders and saves members through the application use case in a rollback transaction for every chain, then checks the stored order and sequence links. Native hierarchical links retain their source record and connect to their local chain-reference involvement in the editor.

Explicit ownership changes now update peer occurrences within the same model. A peer uses a matching owner occurrence from its view when available. If the view omits the owner, the model retains the selected owner's ID. The `scripts/check-entertainment-ownership.ts 8` test detaches one non-port element through the update use case in each of the 20 reference views, checks its peers, and rolls back. Reassignment and cross-view cycle detection also have policy tests.

| Reference view | Stored nodes / edges | Visible nodes / edges checked in Chrome | Chrome rename + delete | Capella rename + delete + undo (semantic type) |
| --- | ---: | ---: | --- | --- |
| [LAB] IFE System - All Components, CEs | 47 / 12 | 47 / 12 | Pass | Pass (Part) |
| [LAB] [BUILD] Template | 70 / 0 | 70 / 0 | Pass | Pass (Part) |
| [LAB] [BUILD] All Components, Functions, CEs, FEs | 266 / 147 | 266 / 100 | Pass | Pass (Part) |
| [LAB][CTX] Watch Imposed Video on Cabin Screen FC | 55 / 27 | 55 / 26 | Pass | Pass (Part) |
| [LAB][CTX] Start Playing VOD Movie FC | 35 / 15 | 35 / 15 | Pass | Pass (Part) |
| [LAB][CTX] Broadcast Audio Announcement FC | 40 / 15 | 40 / 15 | Pass | Pass (Part) |
| [OAB] All Operational Activities and Entities | 31 / 25 | 31 / 23 | Pass | Pass (OperationalActivity) |
| [OAB] High-Level Expected Activities | 13 / 0 | 13 / 0 | Pass | Pass (OperationalActivity) |
| [PAB] Implementation and Behaviour Components | 100 / 29 | 100 / 21 | Pass | Pass (Part) |
| [PAB] Focus on Network Setup, Configuration and Tests | 36 / 12 | 36 / 12 | Pass | Pass (Part) |
| [PAB] [BUILD] All PCs, PFs, FEs | 346 / 140 | 346 / 131 | Pass | Pass (Part) |
| [PAB] [BUILD] Template | 151 / 7 | 151 / 0 | Pass | Pass (Part) |
| [PAB] [CTX] Watch Imposed Video on Cabin Screen FC | 99 / 38 | 99 / 33 | Pass | Pass (Part) |
| [PAB] [CTX] Start Playing VOD Movie FC | 88 / 36 | 88 / 34 | Pass | Pass (Part) |
| [PAB] Focus on SVDU Audio Video Playing | 39 / 13 | 39 / 11 | Pass | Pass (Part) |
| [PAB] Focus on Network Transport | 31 / 14 | 31 / 14 | Pass | Pass (Part) |
| [PAB] Remote diagnostic equipment SW | 32 / 26 | 32 / 26 | Pass | Pass (Part) |
| [SAB] High Level System Overview | 121 / 28 | 87 / 28 | Pass | Pass (SystemFunction) |
| [SAB] Top Level System Overview | 99 / 26 | 65 / 26 | Pass | Pass (Part) |
| [SAB] High Level System Overview with some FCs | 125 / 37 | 91 / 28 | Pass | Pass (SystemFunction) |
