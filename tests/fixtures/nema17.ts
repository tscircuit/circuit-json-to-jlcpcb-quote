import {
  createBoardFeatures,
  createJlcPart,
  createPricedBomLine,
} from "./create-test-order"

// seveibar/nema17-usb-stepper v0.6.3, CH32X035 + SS8812T.
export const nema17Features = createBoardFeatures({
  widthMm: 42.3,
  heightMm: 42.32,
  numLayers: 4,
  thicknessMm: 1.6,
  viaCount: 127,
  smallestVia: { holeDiameterMm: 0.3, padDiameterMm: 0.5 },
  viaSizes: [
    { holeDiameterMm: 0.3, padDiameterMm: 0.5 },
    { holeDiameterMm: 0.3, padDiameterMm: 0.6 },
    { holeDiameterMm: 0.4, padDiameterMm: 0.8 },
  ],
  holeCount: 143,
  smtJointsPerBoard: 216,
})

// Effective unit prices from the 100-board CLI run on 2026-12-20.
// Keep the estimator's spare quantities and price range reproducible offline.
const parts: [
  lcsc: string,
  references: string,
  packageName: string,
  isBasic: boolean,
  unitPrice: number,
][] = [
  ["C49118551", "U1", "QSOP28", false, 0.3311],
  [
    "C1525",
    "C_VDD1 C_RST C_VREF_A C_VREF_B C_VBUS_SENSE C_NTC",
    "0402",
    true,
    0.0043,
  ],
  ["C52923", "C_VDD2 C_DRV_3V3", "0402", true, 0.0081],
  ["C11702", "R_BOOT R_ADC_A R_ADC_B", "0402", true, 0.0036],
  ["C318884", "SW_BOOT", "SMD-4P,5.1x5.1mm", true, 0.0207],
  ["C25741", "R_DP_PD R_VBUS_TOP", "0402", true, 0.0015],
  ["C2765186", "J_USB J_MOTOR_USB", "SMD", false, 0.0585],
  [
    "C25905",
    "R_CC1 R_CC2 R_PD_CC1 R_PD_CC2 R_ENC_SDA R_ENC_SCL",
    "0402",
    true,
    0.0024,
  ],
  ["C52212029", "D_STATUS", "SMD-4P,1.6x1.5mm", false, 0.0044],
  ["C25104", "R_LED_R R_LED_G R_LED_B R_BUZZ", "0402", true, 0.0041],
  ["C391037", "BZ1", "SMD,12x12mm", false, 0.2771],
  ["C52988551", "F_MOTOR_VBUS", "1206", false, 0.04],
  ["C2891718", "D_MOTOR_BLOCK", "SMA(DO-214AC)", false, 0.0327],
  ["C19271225", "C_MOTOR_BULK", "SMD,D6.3XL5.4mm", false, 0.04],
  ["C2842387", "D_MOTOR_TVS", "SMA(DO-214AC)", false, 0.044],
  ["C81598", "D_VBUS D_VM", "SOD-123", true, 0.0124],
  ["C347186", "U3", "SOT-89", false, 0.0418],
  ["C7472958", "C_VSYS C_VM1 C_VM2", "0603", false, 0.0147],
  ["C33546003", "C_3V3", "0603", false, 0.0291],
  ["C3010797", "DRIVER", "ETSSOP-28", false, 0.3508],
  ["C15195", "C_CP C_ADC_A C_ADC_B", "0402", true, 0.0041],
  ["C960916", "C_VCP C_VMA C_VMB", "0402", false, 0.0093],
  ["C26083", "R_VCP", "0402", true, 0.0024],
  [
    "C25744",
    "R_VREF_A_S R_VREF_A_G R_VREF_B_S R_VREF_B_G R_VBUS_BOT R_NTC_PU",
    "0402",
    true,
    0.0033,
  ],
  ["C160921", "R_ISEN_A R_ISEN_B", "1206", false, 0.0146],
  ["C18077892", "J1", "SMD,P=2mm,卧贴", false, 0.0478],
  ["C95939", "RT1", "0402", false, 0.015],
]

export const nema17BomAt100 = parts.map(
  ([lcsc, references, packageName, isBasic, unitPrice]) => {
    const designators = references.split(" ")
    return createPricedBomLine({
      designators,
      quantity: designators.length,
      part: createJlcPart({
        lcsc,
        package: packageName,
        isBasic,
        unitPrice,
        billing: null,
      }),
    })
  },
)
