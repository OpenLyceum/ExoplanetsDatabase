/**
 * ExploreScreenSummaryContent.ts
 *
 * Screen-reader summary for the Explore screen. The current details say how many planets pass
 * the filters and which planet is selected, and update as they change.
 */

import { DerivedProperty } from "scenerystack/axon";
import { StringUtils } from "scenerystack/phetcommon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { formatCount } from "../../common/view/format.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { ExploreModel } from "../model/ExploreModel.js";

export class ExploreScreenSummaryContent extends ScreenSummaryContent {
  public constructor(model: ExploreModel) {
    const a11y = StringManager.getInstance().getExploreA11yStrings();
    const database = model.database;
    const currentDetailsProperty = new DerivedProperty(
      [
        database.matchingPlanetsProperty,
        database.selectedPlanetProperty,
        a11y.currentDetailsPatternStringProperty,
        a11y.selectedPatternStringProperty,
        a11y.noSelectionStringProperty,
      ],
      (matches, selected, pattern, selectedPattern, none) =>
        StringUtils.fillIn(pattern, {
          count: formatCount(matches.length),
          selection:
            selected === null
              ? none
              : StringUtils.fillIn(selectedPattern, { name: database.catalog.names[selected] ?? "" }),
        }),
    );
    super({
      playAreaContent: a11y.screenSummary.playAreaStringProperty,
      controlAreaContent: a11y.screenSummary.controlAreaStringProperty,
      currentDetailsContent: currentDetailsProperty,
      interactionHintContent: a11y.screenSummary.interactionHintStringProperty,
    });
  }
}
