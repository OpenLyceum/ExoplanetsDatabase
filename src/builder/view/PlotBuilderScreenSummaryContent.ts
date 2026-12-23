/**
 * PlotBuilderScreenSummaryContent.ts
 *
 * Screen-reader summary for the Plot Builder. The current details name the two plotted
 * quantities, how many planets pass the filters and how many of them are plotted, and the selected
 * planet.
 */

import { DerivedProperty } from "scenerystack/axon";
import { localeProperty } from "scenerystack/joist";
import { StringUtils } from "scenerystack/phetcommon";
import { ScreenSummaryContent } from "scenerystack/sim";
import { quantityName } from "../../common/view/dataStyles.js";
import { formatCount } from "../../common/view/format.js";
import { StringManager } from "../../i18n/StringManager.js";
import type { PlotBuilderModel } from "../model/PlotBuilderModel.js";

export class PlotBuilderScreenSummaryContent extends ScreenSummaryContent {
  public constructor(model: PlotBuilderModel) {
    const strings = StringManager.getInstance();
    const a11y = strings.getPlotBuilderA11yStrings();
    const explore = strings.getExploreA11yStrings();
    const database = model.database;
    const currentDetailsProperty = new DerivedProperty(
      [
        model.xQuantityProperty,
        model.yQuantityProperty,
        database.matchingPlanetsProperty,
        model.plottedCountProperty,
        database.selectedPlanetProperty,
        a11y.currentDetailsPatternStringProperty,
        explore.selectedPatternStringProperty,
        explore.noSelectionStringProperty,
        localeProperty,
      ],
      (x, y, matches, plotted, selected, pattern, selectedPattern, none) =>
        StringUtils.fillIn(pattern, {
          x: quantityName(x).value,
          y: quantityName(y).value,
          count: formatCount(matches.length),
          plotted: formatCount(plotted),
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
