import { MATCH_COUNT_NODE_SETTINGS } from "../../ExoplanetsDatabaseConstants.js";

/**
 * MatchCountNode.ts
 *
 * "1 175 of 6 464 planets": how many planets pass the filters, the number the activity asks for
 * after each filter. Announced to screen readers when it changes.
 */

import { DerivedProperty, type TReadOnlyProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { Text, type TextOptions } from "scenerystack/scenery";
import type { ExoplanetDatabase } from "../../common/model/ExoplanetDatabase.js";
import ExoplanetsDatabaseColors from "../../ExoplanetsDatabaseColors.js";
import { FONTS } from "../../ExoplanetsDatabaseConstants.js";
import { StringManager } from "../../i18n/StringManager.js";
import { formatCount } from "./format.js";

export class MatchCountNode extends Text {
  public readonly countStringProperty: TReadOnlyProperty<string>;

  public constructor(database: ExoplanetDatabase, options?: TextOptions) {
    const common = StringManager.getInstance().getCommonStrings();
    const countStringProperty = new DerivedProperty(
      [
        database.matchingPlanetsProperty,
        common.matchCountPatternStringProperty,
        common.planetCountPatternStringProperty,
      ],
      (matches, pattern, allPattern) =>
        matches.length === database.catalog.size
          ? StringUtils.fillIn(allPattern, { count: formatCount(matches.length) })
          : StringUtils.fillIn(pattern, {
              count: formatCount(matches.length),
              total: formatCount(database.catalog.size),
            }),
    );
    super(countStringProperty, {
      font: FONTS.MATCH_COUNT,
      fill: ExoplanetsDatabaseColors.textColorProperty,
      maxWidth: MATCH_COUNT_NODE_SETTINGS.MAX_WIDTH,
      ...options,
    });
    this.countStringProperty = countStringProperty;
    countStringProperty.lazyLink((text) => this.addAccessibleResponse(text));
  }

  public override dispose(): void {
    super.dispose();
    this.countStringProperty.dispose();
  }
}
