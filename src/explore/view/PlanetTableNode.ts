import { PLANET_TABLE_NODE_SETTINGS } from "../../ExoplanetsDatabaseConstants.js";
import type { ExoplanetsDatabasePreferencesModel } from "../../preferences/ExoplanetsDatabasePreferencesModel.js";
/**
 * PlanetTableNode.ts
 *
 * The simplified archive table. Only `rowCount` rows are ever built; scrolling rewrites their text
 * from the sorted, filtered planet list, so thousands of planets cost no more than a screenful.
 * Each header sorts by its column (press again to reverse) and has a filter button that opens the
 * column's FilterDialog, as the archive puts a filter box under every header.
 *
 * Sort/filter window state (first row, visible indices, sort indicators) lives on ExploreModel;
 * this node owns virtualization and Scenery/DOM only.
 *
 * Keyboard: the table body is one focusable element; the up/down arrows, Page Up/Down, Home and
 * End move the selected planet, and the table scrolls to keep it in view. Each move speaks the row.
 */

import {
  DerivedProperty,
  Multilink,
  NumberProperty,
  PatternStringProperty,
  type TReadOnlyProperty,
} from "scenerystack/axon";
import { Dimension2, Range, roundSymmetric } from "scenerystack/dot";
import { localeProperty } from "scenerystack/joist";
import { Shape } from "scenerystack/kite";
import { StringUtils } from "scenerystack/phetcommon";
import { FireListener, KeyboardListener, Node, Path, Rectangle, RichText, Text } from "scenerystack/scenery";
import { PhetFont } from "scenerystack/scenery-phet";
import { RectangularPushButton, VSlider } from "scenerystack/sun";
import type { DiscoveryMethod } from "../../common/model/DiscoveryMethod.js";
import type { Quantity } from "../../common/model/Quantity.js";
import { TableColumn } from "../../common/model/TableColumn.js";
import {
  labelValueText,
  methodColor,
  methodMarker,
  methodName,
  methodShortName,
  plainText,
  planetValueText,
  planetValueWithUnit,
  quantityName,
  quantityShortName,
  quantityUnit,
} from "../../common/view/dataStyles.js";
import { showFilterDialog } from "../../common/view/FilterDialog.js";
import { formatCount } from "../../common/view/format.js";
import ExoplanetsDatabaseColors from "../../ExoplanetsDatabaseColors.js";
import { FONTS } from "../../ExoplanetsDatabaseConstants.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { ColumnSortState, ExploreModel } from "../model/ExploreModel.js";

const ROW_HEIGHT: number = PLANET_TABLE_NODE_SETTINGS.ROW_HEIGHT;
const HEADER_HEIGHT: number = PLANET_TABLE_NODE_SETTINGS.HEADER_HEIGHT;
const SCROLL_BAR_WIDTH: number = PLANET_TABLE_NODE_SETTINGS.SCROLL_BAR_WIDTH;
const NAME_COLUMN_WIDTH: number = PLANET_TABLE_NODE_SETTINGS.NAME_COLUMN_WIDTH;
const METHOD_COLUMN_WIDTH: number = PLANET_TABLE_NODE_SETTINGS.METHOD_COLUMN_WIDTH;
const CELL_PADDING: number = PLANET_TABLE_NODE_SETTINGS.CELL_PADDING;
const FILTER_BUTTON_SIZE: number = PLANET_TABLE_NODE_SETTINGS.FILTER_BUTTON_SIZE;

/** A funnel, the usual filter icon. */
const FUNNEL_SHAPE = new Shape()
  .moveTo(0, 0)
  .lineTo(PLANET_TABLE_NODE_SETTINGS.FUNNEL_SHAPE_X, 0)
  .lineTo(PLANET_TABLE_NODE_SETTINGS.FUNNEL_NECK_X, PLANET_TABLE_NODE_SETTINGS.FUNNEL_SHAPE_Y)
  .lineTo(PLANET_TABLE_NODE_SETTINGS.FUNNEL_NECK_X, PLANET_TABLE_NODE_SETTINGS.FUNNEL_NECK_BOTTOM_Y)
  .lineTo(PLANET_TABLE_NODE_SETTINGS.FUNNEL_TIP_X, PLANET_TABLE_NODE_SETTINGS.FUNNEL_TIP_Y)
  .lineTo(PLANET_TABLE_NODE_SETTINGS.FUNNEL_TIP_X, PLANET_TABLE_NODE_SETTINGS.FUNNEL_SHAPE_Y)
  .close();

/** One column's header and its column of cells, built once and repositioned when columns change. */
class ColumnNodes {
  public readonly header: Node;
  public readonly cells: Node[];
  private readonly headerBackground: Rectangle;
  private readonly headerLabel: Text;
  private readonly unitLabel: RichText;
  private readonly sortIndicator: Text;
  private readonly filterButton: RectangularPushButton | null;
  private readonly filterIcon: Path | null;
  private readonly texts: Text[];
  private readonly markers: Path[];

  public readonly column: TableColumn;

  public constructor(
    column: TableColumn,
    model: ExploreModel,
    rowCount: number,
    preferences: ExoplanetsDatabasePreferencesModel,
  ) {
    this.column = column;
    const strings = StringManager.getInstance().getExploreStrings();
    const quantity = column.quantity;

    let label: TReadOnlyProperty<string>;
    if (column === TableColumn.NAME) {
      label = strings.nameColumnStringProperty;
    } else if (column === TableColumn.METHOD) {
      label = strings.methodColumnStringProperty;
    } else {
      const q = quantity as Quantity;
      label = new PatternStringProperty(
        StringManager.getInstance().getCommonStrings().labelWithUnitPatternStringProperty,
        { label: quantityShortName(q), unit: quantityUnit(q) },
      );
    }
    this.headerBackground = new Rectangle(0, 0, 1, HEADER_HEIGHT, {
      fill: ExoplanetsDatabaseColors.tableHeaderColorProperty,
    });
    // Two lines: the short name, then the unit and the sort arrow (the filter button sits at the right).
    this.headerLabel = new Text(quantity === null ? label : quantityShortName(quantity), {
      font: FONTS.TABLE_HEADER,
      fill: ExoplanetsDatabaseColors.textColorProperty,
    });
    this.unitLabel = new RichText(quantity === null ? "" : quantityUnit(quantity), {
      font: FONTS.SMALL,
      fill: ExoplanetsDatabaseColors.secondaryTextColorProperty,
    });
    this.sortIndicator = new Text("", {
      font: new PhetFont(PLANET_TABLE_NODE_SETTINGS.SORT_INDICATOR_FONT_SIZE),
      fill: ExoplanetsDatabaseColors.accentColorProperty,
    });

    // The header's name says whether, and which way, the table is sorted by it.
    const a11y = StringManager.getInstance().getExploreA11yStrings();
    const database = model.database;
    const columnName = quantity === null ? label : quantityName(quantity);
    const sortLabelProperty = new DerivedProperty(
      [
        database.sortColumnProperty,
        database.sortAscendingProperty,
        columnName,
        strings.sortByPatternStringProperty,
        a11y.sortByAscendingPatternStringProperty,
        a11y.sortByDescendingPatternStringProperty,
      ],
      (sortColumn, isAscending, name, unsorted, ascending, descending) =>
        StringUtils.fillIn(sortColumn !== column ? unsorted : isAscending ? ascending : descending, { column: name }),
    );
    const sortTarget: Node = new Node({
      children: [this.headerBackground, this.headerLabel, this.unitLabel, this.sortIndicator],
      cursor: "pointer",
      tagName: "button",
      accessibleName: sortLabelProperty,
      inputListeners: [
        new FireListener({
          fire: () => {
            database.sortBy(column);
            const pattern = database.sortAscendingProperty.value
              ? a11y.sortedAscendingPatternStringProperty
              : a11y.sortedDescendingPatternStringProperty;
            sortTarget.addAccessibleResponse(StringUtils.fillIn(pattern.value, { column: columnName.value }));
          },
        }),
      ],
    });

    if (quantity) {
      const criterion = model.database.filter.criterion(quantity);
      this.filterIcon = new Path(FUNNEL_SHAPE, { fill: ExoplanetsDatabaseColors.secondaryTextColorProperty });
      this.filterButton = new RectangularPushButton({
        content: this.filterIcon,
        baseColor: ExoplanetsDatabaseColors.tableHeaderColorProperty,
        xMargin: PLANET_TABLE_NODE_SETTINGS.FILTER_BUTTON_X_MARGIN,
        yMargin: PLANET_TABLE_NODE_SETTINGS.FILTER_BUTTON_Y_MARGIN,
        minWidth: FILTER_BUTTON_SIZE,
        minHeight: FILTER_BUTTON_SIZE,
        accessibleName: new PatternStringProperty(strings.filterColumnPatternStringProperty, {
          column: quantityShortName(quantity),
        }),
        listener: () => showFilterDialog(criterion, preferences),
      });
      const updateIcon = (): void => {
        (this.filterIcon as Path).fill = criterion.isActive
          ? ExoplanetsDatabaseColors.activeFilterColorProperty
          : ExoplanetsDatabaseColors.secondaryTextColorProperty;
      };
      model.database.filter.changedEmitter.addListener(updateIcon);
      updateIcon();
    } else {
      this.filterButton = null;
      this.filterIcon = null;
    }
    this.header = new Node({ children: this.filterButton ? [sortTarget, this.filterButton] : [sortTarget] });

    this.texts = [];
    this.markers = [];
    this.cells = [];
    for (let r = 0; r < rowCount; r++) {
      const text = new Text("", {
        font: FONTS.TABLE,
        fill: ExoplanetsDatabaseColors.textColorProperty,
        pickable: false,
      });
      const children: Node[] = [text];
      if (column === TableColumn.METHOD) {
        const marker = new Path(null, { pickable: false });
        this.markers.push(marker);
        children.unshift(marker);
      }
      this.texts.push(text);
      this.cells.push(new Node({ children, pickable: false }));
    }
  }

  /** Lays the header and cells out at width w. */
  public layout(width: number): void {
    this.headerBackground.setRectWidth(width);
    const filterRoom = this.filterButton ? FILTER_BUTTON_SIZE + 4 : 0;
    this.headerLabel.maxWidth = width - 2 * CELL_PADDING - PLANET_TABLE_NODE_SETTINGS.LAYOUT_MAX_WIDTH_OFFSET;
    this.headerLabel.left = CELL_PADDING;
    this.headerLabel.top = PLANET_TABLE_NODE_SETTINGS.TOP_TOP;
    this.unitLabel.maxWidth = Math.max(
      PLANET_TABLE_NODE_SETTINGS.LAYOUT_MAX_WIDTH,
      width - 2 * CELL_PADDING - filterRoom,
    );
    this.unitLabel.left = CELL_PADDING;
    this.unitLabel.bottom = HEADER_HEIGHT - PLANET_TABLE_NODE_SETTINGS.LAYOUT_BOTTOM_OFFSET;
    this.sortIndicator.right = width - 2;
    this.sortIndicator.top = 2;
    if (this.filterButton) {
      this.filterButton.right = width - 2;
      this.filterButton.bottom = HEADER_HEIGHT - 3;
    }
    const markerRoom = this.markers.length > 0 ? 12 : 0;
    this.texts.forEach((text, r) => {
      text.maxWidth = width - 2 * CELL_PADDING - markerRoom;
      text.left = CELL_PADDING + markerRoom;
      text.centerY = ROW_HEIGHT / 2;
      const marker = this.markers[r];
      if (marker) {
        marker.center = marker.center.setXY(CELL_PADDING + 4, ROW_HEIGHT / 2);
      }
    });
  }

  public setSortState(state: ColumnSortState): void {
    this.sortIndicator.string = state === "ascending" ? "▲" : state === "descending" ? "▼" : "";
    this.sortIndicator.right = this.headerBackground.right - 2;
  }

  /** Writes planet `index` (or nothing, for null) into row r. */
  public fill(r: number, index: number | null, model: ExploreModel): void {
    const text = this.texts[r] as Text;
    const marker = this.markers[r];
    if (index === null) {
      text.string = "";
      if (marker) {
        marker.shape = null;
      }
      return;
    }
    const catalog = model.database.catalog;
    if (this.column === TableColumn.NAME) {
      text.string = catalog.names[index] ?? "";
      text.fill = ExoplanetsDatabaseColors.textColorProperty;
      return;
    }
    if (this.column === TableColumn.METHOD) {
      const method = catalog.methods[index] as DiscoveryMethod;
      text.string = methodShortName(method).value;
      text.fill = ExoplanetsDatabaseColors.textColorProperty;
      if (marker) {
        marker.shape = methodMarker(method).toShape(4);
        marker.fill = methodColor(method);
        marker.center = marker.center.setXY(CELL_PADDING + 4, ROW_HEIGHT / 2);
      }
      return;
    }
    const quantity = this.column.quantity as Quantity;
    const value = planetValueText(catalog, index, quantity);
    if (value === null) {
      text.string = "—";
      text.fill = ExoplanetsDatabaseColors.estimatedTextColorProperty;
      return;
    }
    const estimated = catalog.isCalculated(index, quantity);
    text.string = value;
    text.fill = estimated
      ? ExoplanetsDatabaseColors.estimatedTextColorProperty
      : ExoplanetsDatabaseColors.textColorProperty;
  }
}

export class PlanetTableNode extends Node {
  private readonly preferences: ExoplanetsDatabasePreferencesModel;
  private readonly model: ExploreModel;
  private readonly rowCount: number;
  private readonly tableWidth: number;
  private readonly columnNodes = new Map<TableColumn, ColumnNodes>();
  private readonly columnsLayer = new Node();
  private readonly rowBackgrounds: Rectangle[] = [];
  private readonly noMatchesText: Text;
  private visibleColumnNodes: ColumnNodes[] = [];

  /** The focusable table body (for the keyboard traversal order). */
  public readonly bodyNode: Node;
  public readonly scrollBar: VSlider;

  public constructor(
    model: ExploreModel,
    preferences: ExoplanetsDatabasePreferencesModel,
    width: number,
    rowCount: number = model.rowCount,
  ) {
    // Lives as long as the Explore screen, which lives as long as the sim.
    super({ isDisposable: false });
    this.preferences = preferences;
    this.model = model;
    this.rowCount = rowCount;
    this.tableWidth = width - SCROLL_BAR_WIDTH - 4;
    const strings = StringManager.getInstance().getExploreStrings();
    const database = model.database;
    const bodyHeight = rowCount * ROW_HEIGHT;

    // ── Rows ──────────────────────────────────────────────────────────────────
    for (let r = 0; r < rowCount; r++) {
      const background = new Rectangle(0, HEADER_HEIGHT + r * ROW_HEIGHT, this.tableWidth, ROW_HEIGHT, {
        cursor: "pointer",
        inputListeners: [
          new FireListener({
            fire: () => {
              const index = model.planetAtRow(r);
              if (index !== null) {
                database.selectedPlanetProperty.value = index;
              }
            },
          }),
        ],
      });
      this.rowBackgrounds.push(background);
    }
    this.noMatchesText = new Text(strings.noMatchesStringProperty, {
      font: FONTS.LABEL,
      fill: ExoplanetsDatabaseColors.secondaryTextColorProperty,
      left: CELL_PADDING,
      top: HEADER_HEIGHT + PLANET_TABLE_NODE_SETTINGS.TOP_GAP,
      maxWidth: this.tableWidth - 2 * CELL_PADDING,
    });

    this.bodyNode = new Node({
      children: [...this.rowBackgrounds, this.noMatchesText],
      tagName: "div",
      focusable: true,
      accessibleName: strings.tableStringProperty,
      accessibleHelpText: strings.tableHelpStringProperty,
    });
    this.bodyNode.addInputListener(
      new KeyboardListener({
        keys: ["arrowUp", "arrowDown", "pageUp", "pageDown", "home", "end"] as const,
        fire: (_event, key) => {
          const sorted = database.sortedPlanetsProperty.value;
          if (sorted.length === 0) {
            return;
          }
          const selected = database.selectedPlanetProperty.value;
          const current = selected === null ? -1 : sorted.indexOf(selected);
          const steps: Record<string, number> = {
            arrowUp: -1,
            arrowDown: 1,
            pageUp: -rowCount,
            pageDown: rowCount,
            home: -sorted.length,
            end: sorted.length,
          };
          // With nothing selected yet, any key selects the first row.
          const target = current < 0 ? 0 : current + (steps[key] ?? 0);
          const next = Math.max(0, Math.min(sorted.length - 1, target));
          const index = sorted[next] ?? null;
          database.selectedPlanetProperty.value = index;
          if (index !== null) {
            this.bodyNode.addAccessibleResponse(this.describeRow(index));
          }
        },
      }),
    );
    // Mouse wheel and trackpad scrolling.
    this.bodyNode.addInputListener({
      wheel: (event) => {
        const delta = event.domEvent?.deltaY ?? 0;
        model.scrollBy(Math.sign(delta) * Math.max(1, roundSymmetric(Math.abs(delta) / ROW_HEIGHT)));
        event.handle();
      },
    });

    // ── Scroll bar: a vertical slider on 0 (bottom) … 1 (top) ────────────────
    const scrollProperty = new NumberProperty(1, { range: new Range(0, 1) });
    let syncing = false;
    scrollProperty.lazyLink((scroll) => {
      if (!syncing) {
        syncing = true;
        model.setFirstRowFromScrollFraction(scroll);
        syncing = false;
      }
    });
    model.firstRowProperty.lazyLink(() => {
      if (!syncing) {
        syncing = true;
        scrollProperty.value = model.scrollFractionFromFirstRow();
        syncing = false;
      }
      this.refresh();
    });
    this.scrollBar = new VSlider(scrollProperty, new Range(0, 1), {
      trackSize: new Dimension2(PLANET_TABLE_NODE_SETTINGS.DIMENSION2_WIDTH, bodyHeight - 24),
      thumbSize: new Dimension2(SCROLL_BAR_WIDTH, PLANET_TABLE_NODE_SETTINGS.SCROLL_BAR_HEIGHT),
      trackFillEnabled: ExoplanetsDatabaseColors.tableHeaderColorProperty,
      keyboardStep: PLANET_TABLE_NODE_SETTINGS.SCROLL_BAR_KEYBOARD_STEP,
      shiftKeyboardStep: PLANET_TABLE_NODE_SETTINGS.SCROLL_BAR_SHIFT_KEYBOARD_STEP,
      pageKeyboardStep: PLANET_TABLE_NODE_SETTINGS.SCROLL_BAR_PAGE_KEYBOARD_STEP,
      accessibleName: strings.scrollBarStringProperty,
      pdomCreateAriaValueText: () => this.describeScrollPosition(),
      pdomDependencies: [database.sortedPlanetsProperty, model.firstRowProperty, localeProperty],
      left: this.tableWidth + PLANET_TABLE_NODE_SETTINGS.SCROLL_BAR_LEFT_GAP,
      top: HEADER_HEIGHT + 12,
    });

    this.children = [this.bodyNode, this.columnsLayer, this.scrollBar];

    // ── Updates ───────────────────────────────────────────────────────────────
    model.visibleColumnsProperty.lazyLink(() => this.relayout());
    database.sortedPlanetsProperty.link(() => {
      syncing = true;
      scrollProperty.value = model.scrollFractionFromFirstRow();
      syncing = false;
      this.scrollBar.enabled = model.maxFirstRowProperty.value > 0;
      model.scrollToSelection();
      this.refresh();
    });
    Multilink.multilink([database.sortColumnProperty, database.sortAscendingProperty], () =>
      this.updateSortIndicators(),
    );
    database.selectedPlanetProperty.lazyLink(() => {
      model.scrollToSelection();
      this.refresh();
    });
    // Method names are written into cells, so rewrite them when the language changes.
    localeProperty.lazyLink(() => this.refresh());
    this.relayout();
  }

  /** Rebuilds the column layout after the visible columns change. */
  private relayout(): void {
    const columns = this.model.visibleColumns;
    this.visibleColumnNodes = columns.map((column) => {
      let nodes = this.columnNodes.get(column);
      if (!nodes) {
        nodes = new ColumnNodes(column, this.model, this.rowCount, this.preferences);
        this.columnNodes.set(column, nodes);
      }
      return nodes;
    });
    const fixed = NAME_COLUMN_WIDTH + (columns.includes(TableColumn.METHOD) ? METHOD_COLUMN_WIDTH : 0);
    const flexible = columns.filter((c) => c.quantity !== null).length;
    const flexibleWidth = flexible > 0 ? (this.tableWidth - fixed) / flexible : 0;

    const children: Node[] = [];
    let x = 0;
    for (const nodes of this.visibleColumnNodes) {
      const width =
        nodes.column === TableColumn.NAME
          ? NAME_COLUMN_WIDTH
          : nodes.column === TableColumn.METHOD
            ? METHOD_COLUMN_WIDTH
            : flexibleWidth;
      nodes.layout(width);
      nodes.header.x = x;
      children.push(nodes.header);
      nodes.cells.forEach((cell, r) => {
        cell.x = x;
        cell.y = HEADER_HEIGHT + r * ROW_HEIGHT;
        children.push(cell);
      });
      x += width;
    }
    this.columnsLayer.children = children;
    this.updateSortIndicators();
    this.refresh();
  }

  private updateSortIndicators(): void {
    for (const nodes of this.columnNodes.values()) {
      nodes.setSortState(this.model.sortStateFor(nodes.column));
    }
  }

  /** The planet's name and the values in the visible columns, as spoken when the selection moves. */
  private describeRow(index: number): string {
    const catalog = this.model.database.catalog;
    const strings = StringManager.getInstance();
    const parts = this.model.visibleColumns.map((column) => {
      if (column === TableColumn.NAME) {
        return catalog.names[index] ?? "";
      }
      if (column.quantity === null) {
        const label = strings.getExploreStrings().methodColumnStringProperty.value;
        return labelValueText(label, methodName(catalog.methods[index] as DiscoveryMethod).value);
      }
      const value = planetValueWithUnit(catalog, index, column.quantity);
      return labelValueText(
        quantityName(column.quantity).value,
        value === null ? strings.getExploreA11yStrings().noValueStringProperty.value : plainText(value),
      );
    });
    return parts.join(", ");
  }

  /** "Rows 1 to 17 of 6 464", the scroll bar's spoken value. */
  private describeScrollPosition(): string {
    const a11y = StringManager.getInstance().getExploreA11yStrings();
    const count = this.model.database.sortedPlanetsProperty.value.length;
    if (count === 0) {
      return a11y.scrollEmptyStringProperty.value;
    }
    const first = this.model.firstRowProperty.value;
    return StringUtils.fillIn(a11y.scrollRangePatternStringProperty.value, {
      first: formatCount(first + 1),
      last: formatCount(Math.min(count, first + this.rowCount)),
      count: formatCount(count),
    });
  }

  /** Writes the visible window of planets into the rows. */
  private refresh(): void {
    const model = this.model;
    const window = model.visiblePlanetIndicesProperty.value;
    const selected = model.database.selectedPlanetProperty.value;
    const first = model.firstRowProperty.value;
    for (let r = 0; r < this.rowCount; r++) {
      const index = window[r] ?? null;
      const background = this.rowBackgrounds[r] as Rectangle;
      background.fill =
        index !== null && index === selected
          ? ExoplanetsDatabaseColors.tableSelectedRowColorProperty
          : (first + r) % 2 === 0
            ? ExoplanetsDatabaseColors.tableRowColorProperty
            : ExoplanetsDatabaseColors.tableAlternateRowColorProperty;
      for (const nodes of this.visibleColumnNodes) {
        nodes.fill(r, index, model);
      }
    }
    this.noMatchesText.visible = model.database.sortedPlanetsProperty.value.length === 0;
  }

  public reset(): void {
    this.model.firstRowProperty.reset();
  }
}
