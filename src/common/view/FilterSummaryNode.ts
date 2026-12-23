import { FILTER_SUMMARY_NODE_SETTINGS } from "../../ExoplanetsDatabaseConstants.js";

/**
 * FilterSummaryNode.ts
 *
 * Lists the filters in force in plain words and, beside each one, what to type in the NASA
 * Exoplanet Archive's own table for the same result (hidden when the preference is off). This is
 * the bridge from the sim back to the real archive.
 */

import { Multilink, type TReadOnlyProperty } from "scenerystack/axon";
import { localeProperty } from "scenerystack/joist";
import { StringUtils } from "scenerystack/phetcommon";
import { GridBox, type Node, RichText, Text, VBox } from "scenerystack/scenery";
import type { ArchiveFilter, PlanetFilter } from "../../common/model/PlanetFilter.js";
import { formatBound, type RangeCriterion } from "../../common/model/RangeCriterion.js";
import ExoplanetsDatabaseColors from "../../ExoplanetsDatabaseColors.js";
import { FONTS } from "../../ExoplanetsDatabaseConstants.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { ExoplanetsDatabasePreferencesModel } from "../../preferences/ExoplanetsDatabasePreferencesModel.js";
import { ExoplanetsDatabasePanel } from "../ExoplanetsDatabasePanel.js";
import { boldText, methodName, plainText, quantityName, quantityUnit } from "./dataStyles.js";

/** Most filter lines shown; the rest are summarised as "…". */
const MAX_LINES: number = FILTER_SUMMARY_NODE_SETTINGS.MAX_LINES;

type SummaryLine = {
  /** The filter in plain words. */
  readonly readable: string;
  /** Column title in the archive's table. */
  readonly column: string;
  /** What to type there; empty when nothing would match. */
  readonly text: string;
  /** A remark when typing that gives a different result from the sim's, or null. */
  readonly note: string | null;
};

/** The archive's side of a line. */
const archiveSide = ({ column, text, note }: ArchiveFilter): Pick<SummaryLine, "column" | "text" | "note"> => ({
  column,
  text,
  note:
    note === null ? null : StringManager.getInstance().getExploreStrings().archiveNotes[`${note}StringProperty`].value,
});

/** One plain-words line for a range criterion. */
function describeCriterion(criterion: RangeCriterion): SummaryLine {
  const summary = StringManager.getInstance().getExploreStrings().summary;
  const q = criterion.quantity;
  const min = criterion.lower;
  const max = criterion.upper;
  const values = {
    label: quantityName(q).value,
    min: min === null ? "" : formatBound(min),
    max: max === null ? "" : formatBound(max),
    unit: plainText(quantityUnit(q).value),
  };
  let pattern: TReadOnlyProperty<string> = summary.requireValuePatternStringProperty;
  if (min !== null && max !== null) {
    pattern = summary.rangePatternStringProperty;
  } else if (min !== null) {
    pattern = summary.atLeastPatternStringProperty;
  } else if (max !== null) {
    pattern = summary.atMostPatternStringProperty;
  }
  return {
    readable: StringUtils.fillIn(pattern.value, values).trim(),
    column: q.archiveTitle,
    text: criterion.archiveSyntax ?? "",
    note: null,
  };
}

/**
 * Plain-words description and archive text for every filter in force: the lines the panel shows.
 * @internal Exported for unit tests; not part of the application API.
 */
export function describeFilters(filter: PlanetFilter): SummaryLine[] {
  const summary = StringManager.getInstance().getExploreStrings().summary;
  const lines: SummaryLine[] = [];
  const methodFilter = filter.methodArchiveFilter;
  if (methodFilter) {
    const shown = filter.visibleMethods;
    lines.push({
      readable: StringUtils.fillIn(summary.methodsPatternStringProperty.value, {
        methods: shown.length === 0 ? "—" : shown.map((m) => methodName(m).value).join(", "),
      }),
      ...archiveSide(methodFilter),
    });
  }
  lines.push(...filter.activeCriteria.map(describeCriterion));
  const massFilter = filter.massArchiveFilter;
  if (massFilter) {
    lines.push({
      readable: summary.measuredMassStringProperty.value,
      ...archiveSide(massFilter),
    });
  }
  return lines;
}

/** What to type in the archive for one filter, with the remark (if any) underneath. */
function createArchiveCell(line: SummaryLine, maxWidth: number): Node {
  const cell = new VBox({
    align: "left",
    children: [
      new RichText(`${line.column}: ${line.text === "" ? "—" : boldText(line.text)}`, {
        font: FONTS.CODE,
        fill: ExoplanetsDatabaseColors.codeTextColorProperty,
        maxWidth,
      }),
    ],
  });
  if (line.note !== null) {
    cell.addChild(
      new Text(line.note, {
        font: FONTS.SMALL,
        fill: ExoplanetsDatabaseColors.activeFilterColorProperty,
        maxWidth,
      }),
    );
  }
  return cell;
}

export class FilterSummaryNode extends ExoplanetsDatabasePanel {
  public constructor(filter: PlanetFilter, preferences: ExoplanetsDatabasePreferencesModel, width: number) {
    const content = new VBox({
      align: "left",
      spacing: FILTER_SUMMARY_NODE_SETTINGS.CONTENT_SPACING,
      maxHeight: FILTER_SUMMARY_NODE_SETTINGS.CONTENT_MAX_HEIGHT,
    });
    super(content, {
      minWidth: width,
      maxWidth: width,
      xMargin: FILTER_SUMMARY_NODE_SETTINGS.X_MARGIN,
      yMargin: FILTER_SUMMARY_NODE_SETTINGS.Y_MARGIN,
    });

    const strings = StringManager.getInstance().getExploreStrings();
    const summary = strings.summary;
    const innerWidth = width - 20;
    const showArchive = preferences.showArchiveSyntaxProperty;

    const rebuild = (): void => {
      // disposeSubtree: the grid's Text cells link to localized string and color Properties.
      for (const child of content.children) {
        child.disposeSubtree();
      }
      const archiveColumn = showArchive.value;
      const readableWidth = archiveColumn ? innerWidth * 0.42 : innerWidth;
      const archiveWidth = innerWidth - readableWidth - 12;

      const lines = describeFilters(filter);

      const children: Node[] = [];
      const headings: Node[] = [
        new Text(summary.titleStringProperty, {
          font: FONTS.HEADING,
          fill: ExoplanetsDatabaseColors.accentColorProperty,
          maxWidth: readableWidth,
        }),
      ];
      if (archiveColumn) {
        headings.push(
          new Text(strings.archiveTitleStringProperty, {
            font: FONTS.HEADING,
            fill: ExoplanetsDatabaseColors.accentColorProperty,
            maxWidth: archiveWidth,
          }),
        );
      }
      if (lines.length === 0) {
        children.push(
          new GridBox({ rows: [headings], xSpacing: FILTER_SUMMARY_NODE_SETTINGS.REBUILD_X_SPACING, xAlign: "left" }),
        );
        children.push(
          new Text(archiveColumn ? strings.archiveNoFiltersStringProperty : summary.noneStringProperty, {
            font: FONTS.SMALL,
            fill: ExoplanetsDatabaseColors.secondaryTextColorProperty,
            maxWidth: innerWidth,
          }),
        );
      } else {
        const rows: Node[][] = [headings];
        for (const line of lines.slice(0, MAX_LINES)) {
          const row: Node[] = [
            new Text(line.readable, {
              font: FONTS.SMALL,
              fill: ExoplanetsDatabaseColors.textColorProperty,
              maxWidth: readableWidth,
            }),
          ];
          if (archiveColumn) {
            row.push(createArchiveCell(line, archiveWidth));
          }
          rows.push(row);
        }
        if (lines.length > MAX_LINES) {
          rows.push([new Text("…", { font: FONTS.SMALL, fill: ExoplanetsDatabaseColors.secondaryTextColorProperty })]);
        }
        children.push(
          new GridBox({
            rows,
            xSpacing: FILTER_SUMMARY_NODE_SETTINGS.REBUILD_X_SPACING,
            ySpacing: FILTER_SUMMARY_NODE_SETTINGS.REBUILD_Y_SPACING,
            xAlign: "left",
          }),
        );
      }
      content.children = children;
    };

    filter.changedEmitter.addListener(rebuild);
    const multilink = Multilink.lazyMultilink([showArchive, localeProperty], rebuild);
    rebuild();

    this.disposeFilterSummaryNode = () => {
      filter.changedEmitter.removeListener(rebuild);
      multilink.dispose();
      for (const child of content.children) {
        child.disposeSubtree();
      }
    };
  }

  private readonly disposeFilterSummaryNode: () => void;

  public override dispose(): void {
    this.disposeFilterSummaryNode();
    super.dispose();
  }
}
