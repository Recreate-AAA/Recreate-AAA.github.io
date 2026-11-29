// REVIEW VARIANT: requires head3-rear-neck/model.geometry-fair-chin-preview.glb (or same completed textured topology).
// Kang-Jin Loong visual: one continuous creature built on a single spine.
//  - spine: N nodes at fixed arc spacing (simulation state lives in boss.js; this file only draws it)
//  - trunk: procedural tube with scale/ventral-plate shading, thickness profile from the footage
//  - head: reference-conditioned Tripo head (single snout horn, antlers, crest) cut at the neck and seated on the spine
//  - limbs: four articulated legs with planted-foot IK, claws; mane veils, dorsal fins, whiskers, tail fins
import * as THREE from 'three';
import { CurvedTailFan } from './curved-tail-fan.js';
import { clamp, lerp, smoothstep, mulberry32 } from './rng.js';
import { SkullManePresentation } from './mane-presentation.js';
import { LEG_LENGTHS } from './leg-pose.js';
import { LEG_QUERY_RADII as LEG_SURFACE_RADII } from './leg-query.js';

export const DR = {
  L: 32,            // Isolated source-ratio hypothesis; absolute metre scale remains uncalibrated.
  N: 96,            // spine nodes
  HEAD_SCALE: 7.4,  // raw Tripo head units -> metres
  FORE_U: 0.17, HIND_U: 0.48,
};
DR.DS = DR.L / (DR.N - 1);

// Thickness profile (radius in metres) along u = 0 (neck, behind the skull) .. 1 (tail tip)
// (measured against the recording's side views: slim neck, deep chest and barrel between the fore and hind limbs,
//  then a long whip of a tail about a quarter of the torso's girth)
const RKEYS = [[0, 0.60], [0.05, 0.66], [0.11, 0.96], [0.16, 1.14], [0.24, 1.02], [0.33, 0.84], [0.41, 0.82], [0.48, 0.92], [0.55, 0.74], [0.63, 0.54], [0.72, 0.36], [0.82, 0.25], [0.91, 0.17], [0.97, 0.11], [1.0, 0.05]];
function nominalRadiusAt(u) {
  u = clamp(u, 0, 1);
  for (let i = 1; i < RKEYS.length; i++) {
    if (u <= RKEYS[i][0]) { const a = RKEYS[i - 1], b = RKEYS[i]; const t = (u - a[0]) / (b[0] - a[0]); return lerp(a[1], b[1], t * t * (3 - 2 * t)); }
  }
  return RKEYS[RKEYS.length - 1][1];
}

// Shared physical+rendered profile. Sourcecore L/R≈44–49;32/.72=44.44 is
// a testable scale hypothesis, not a measured absolute source dimension.
// Keep the validated .6m headcap and first1m of neck; blend C1 to the narrower
// nominal profile by u=.1. No group scaling and no separate collision radius.
export function radiusAt(u) {
  u = clamp(u, 0, 1);
  const narrower = nominalRadiusAt(u) * (.72 / 1.14);
  return lerp(.60, narrower, smoothstep(1, DR.L * .1, u * DR.L));
}

const _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
const _a = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const _m = new THREE.Matrix4(), _quat = new THREE.Quaternion();
const WORLD_UP = new THREE.Vector3(0, 1, 0);


// Native scene measurements, prior to quantized mesh-node transforms. Native snout is +X+Z.
// Posterior socket of the derived closed rear-neck asset; face geometry and maps retain original native coordinates.
const HEAD3_CUT = new THREE.Vector3(-.11106236572117702, -.0974104400976479, -.12028733989643561);
const HEAD3_SCALE = 10.8;
const HEAD3_NOSE = new THREE.Vector3(-.16073322969994103, -.3207285449347239, 4.462444841033751);
const HEAD3_YAW = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 4);

// Convex hull of all75291 indexed retained-face vertices, in socket-local metres.
// Unused POSITION storage and posterior-neck vertices are explicitly excluded.
const HEAD3_FACE_SUPPORT = new Float64Array([-1.64240086251,2.1730521177,0.459199676006,-1.63439038554,3.26177415419,1.26448732113,0.0387216130724,1.84076853412,-0.588453902558,-0.12060590882,-0.268366022774,4.51262457991,1.12488547063,3.74941391822,1.3727743141,-0.491624798661,-0.322411898595,4.02839106517,1.66756201213,1.68943235058,0.934008409141,-1.72898726327,1.74358119991,0.941488954424,-0.107083868929,-1.07841016443,3.10832357164,0.218656830303,-0.924175424696,2.99840290373,1.70509466253,1.72893474001,0.936468328551,1.13661808962,3.74172248807,1.30711643487,-0.0826227408763,-1.17839809841,3.53350075907,0.303149791512,-0.864457369993,3.15772109133,0.121289297324,1.84875325782,-0.587038580169,-0.349338430638,-0.0508105537688,4.49162644379,0.303247379898,-0.862202151478,3.14166111366,0.0959189921293,-0.0441176047556,4.4840079197,1.61336611569,2.17995989643,0.434745265151,-0.15050401272,-0.287537436338,4.50663551434,-1.28832548,3.54392798063,1.36014758077,-0.202386488649,-0.0942688284111,4.54853373294,-1.7931326679,1.88684827411,0.919772863221,1.56118638193,2.01569412239,0.510941367021,-1.63679666914,2.19177166509,0.449742427943,0.0901280112121,2.0049474551,-0.545816268742,-1.60254406153,3.26734722518,1.32671247944,1.05286899269,3.71296935671,1.46089246868,-1.2516995932,3.5509290277,1.42349163238,-1.73049517249,1.73157594469,0.957101933083,-0.0679821566265,-1.20832900982,3.49096978622,-0.431874709807,-0.311338792132,4.16859446201,-0.275610695565,-0.100947384162,4.52789466159,-1.18146043938,3.52499927859,1.50513397169,1.07715527004,3.71437348109,1.45462532273,-0.294132133819,-0.118486437338,4.51646542151,-0.527091372652,-0.219956630545,4.01406755594,0.128921779233,-0.0328951373579,4.46509810525,0.0979210079878,1.73878207517,-0.603503334457,1.84129367871,2.06423856454,0.938302676163,0.224802979442,-0.922184877704,3.01839927587,-0.0533328487427,-0.266088515264,4.48351311517,-0.0538749935206,-0.111624305812,4.54400686475,1.62027593175,2.20213711655,0.439947109982,-0.506040429468,-0.276034094716,4.03503870695,0.191525717732,-0.314057884916,4.18075706893,0.0210503220363,-0.0727499149604,4.51908541961,-0.26438012171,-0.0758697984017,4.52875806873,0.0234771207157,-1.06557203283,3.52152553581,0.165364818662,1.51908307936,-0.560968872153,-0.205699492234,1.77287518893,4.21830521832,-1.74317113619,1.75654294907,0.947934847628,0.0617125761565,-0.0799622551088,4.50643487076,0.0298731728911,1.94380578343,-0.565325687631,-0.41594651717,-0.00791460330564,4.43657635818,1.67553791444,1.69104122939,0.944298051826,1.60246875558,2.16360380488,0.431881092539,-0.157620404438,1.54132654962,-0.46373873641,-0.0801737260087,-0.148557909234,4.55243703576,-0.0625361082,-1.18744874596,3.52367009585,-1.82664610747,1.94040338082,0.963507610334,1.17431503513,2.56574249412,2.07900640305,-0.446993232888,-0.430778849404,3.97207925129,0.161667742549,1.53007689951,-0.567190219017,1.10588013239,3.74895974912,1.38610690574,-0.0673455058131,-1.20767086764,3.50252458847,1.13914797258,3.75027027617,1.34884893349,-0.190498618047,1.7967670989,4.22116459293,0.066855681851,1.7436316997,-0.606251744446,0.19718723992,0.0711238146605,4.38300696405,-1.22052638479,3.56538068508,1.38253876493,1.69984882151,1.72587740557,0.926033437359,-1.2452869952,3.56220808117,1.37332116964,0.0784388068365,-0.0784006273203,4.49977222433,1.81616984526,1.97475598453,0.923643248864,-0.0937752672847,-0.246194724448,4.52013621041,-0.0359851463725,-1.08766577203,3.06154808556,0.166186933936,-0.314732312043,4.21421604393,-0.154299724056,-1.07110825707,3.52957675215,0.0490061960498,-0.113445588044,4.50925283719,-0.08598796995,-1.1577315128,3.55719507969,-1.87887052077,2.11815432527,1.02580654151,-0.154198413586,1.80155956162,4.21091292714,-1.27018203681,3.54394475906,1.41226696152,0.320130228889,-0.270131047914,3.94441195509,-0.450783942673,-0.375016556544,4.04990476806,-1.83932966073,1.9747404398,0.956310583159,-1.86509642601,2.04657334414,1.00005780507,-0.348727659939,-0.0695997645456,4.49338198791,-0.0721047134515,-0.286622353873,4.47654165209,-0.0529297005342,-0.182123242639,4.5393018018,-0.202143157416,-0.20524647018,4.53465524536,0.181996252519,0.00862613322659,4.41229022622,-0.376048918654,-0.0523291662661,4.47476691598,-0.0266189294311,-1.18645059381,3.25209766822,-0.502129682477,-0.307581986291,4.01537075055,-1.27610390131,3.55066534314,1.39228067972,1.80763638643,1.94884671497,0.968252540292,-0.0715852501222,-0.219307946795,4.53002636881,1.81457859625,1.9964953205,0.907365820077,-0.201152152588,-0.259860262991,4.50373729048,-0.142281231573,-0.309497606074,4.48482922076,-0.0133432449659,-0.197964137656,4.50576163884,0.233813999083,-0.861926458828,3.3274100805,1.6891049392,1.72080904459,0.918939756168,-1.62734134028,2.15145136827,0.458643253547,1.06543753938,3.73059246653,1.43270477863,-0.226282499688,-0.215243947623,4.51689020433,1.73621817531,1.84347093072,0.865846817856,-0.177018160812,-0.168019737699,4.55155815871,1.73855750502,1.86126749991,0.855520826696,0.0732028816756,2.18796205654,-0.478525296136,0.342585735314,-0.172062517091,3.94805663124,1.85689403718,2.10328147992,0.99698592273,-0.239238840989,-0.0975386485174,4.53987942269,-1.16284635614,3.53673661352,1.49490213762,1.83291759424,2.2043647,1.08891610184,-0.161491487972,-0.286196395569,4.50410926623,0.13512707461,-0.0585614486525,4.4552868085,0.157851210807,-0.035640878238,4.43256872069,0.13774718902,1.87600529534,-0.574992986263,-0.241833598703,-0.149314994808,4.53451496932,-0.153026189799,-0.236417340542,4.53563729392,-0.158545342278,1.77666407118,4.22743293111,-1.69242008652,1.74654497815,0.899501958314,-0.211330423545,-0.17186117592,4.54199984734,-0.162614510463,1.81589615515,4.20153676525,0.0747200961108,1.86025141787,-0.585883687335,0.0863919695334,1.97322347225,-0.557591081046,-1.87903824718,2.09813041937,1.02218239498,0.141396110673,1.97564343193,-0.54864121408,-1.83696756234,1.96361132299,0.972116906628,1.8572707237,2.11528899695,0.994684802539,-0.146038791549,-0.111522072529,4.55665415678,0.202284779166,-0.927769134318,2.99138863669,1.60572508462,2.17660593742,0.424957056952,1.12304801159,3.71928100765,1.41919041553,-0.0780366101375,-1.00618247348,2.95000531605,1.10136413967,3.72020661776,1.43490697281,0.176256217625,-0.322278904855,4.19445561701,-0.0472896384862,-1.17164050309,3.52878168014,0.0525892833447,1.75652872031,-0.601619262131,-0.051729328488,-0.285014914388,4.46243472162,-0.0583053201551,-0.22186394336,4.52297674197,-0.52220328786,-0.236333859623,4.01971657425,0.122260063321,1.93615399644,-0.567349919678,-0.215668628603,-0.133075941044,4.54646972112,1.15454995561,3.72848956985,1.29986770562,-1.61723826705,3.26926259822,1.30404789659,1.53931455932,3.37148798532,1.23283448732,-1.8611062358,2.20070330093,1.11429611935,1.01568265602,3.39857248526,0.829290967299,-1.26799630122,3.55706516309,1.37247992053,-1.64391455842,3.24729173635,1.26081461304,-0.113099977762,-0.207474053633,4.54585778727,-1.22126007149,3.54976490068,1.44765333624,1.1564148941,3.74173301571,1.334021489,0.193732448203,0.0430757886401,4.39689987471,-1.86014268134,2.03333475087,0.971506048692,1.79170615827,1.9116729497,0.940552850332,0.0529156635736,1.86838237712,-0.583845613789,-0.253338094667,-0.17932231388,4.51827737846,0.175127030432,-0.990097879981,3.25253797911,-1.87768084972,2.09741626684,1.01503832026,-1.67959974668,1.67378465426,0.964840261752,0.154347683054,2.00118933331,-0.531396217961,-1.16416538415,3.32750925033,0.829087299522,-0.281738699544,-0.930691871196,3.01402259959,1.14875475827,3.74346135859,1.31776171103,-1.62490482929,3.24594650097,1.31781867636,-0.193851866663,-0.117532863177,4.55274817871,-0.535452801423,-0.263551764546,3.9271876049,-1.76158367442,1.85662982645,0.886990696823,0.015700408057,-0.159489961731,4.50707274288,-0.0231195890231,-1.07051278726,3.03519381261,-0.456237260795,0.0681810094637,4.3815373225,1.10943341394,3.74998602981,1.33114705158,-0.193108729357,1.76191138901,4.23431262155,-0.427237691203,0.019081645385,4.42848803731,1.71995450079,1.82675994246,0.856521572916,-0.187855473243,-0.236310172426,4.52481894086,1.62582135691,2.2334941946,0.447102103781,-0.169994704875,1.76552557818,4.23521487795,-0.495566252843,-0.303379729558,4.04324729765,-0.3831732198,-0.0336800224891,4.46838959054,1.79644460366,1.92191963619,0.931946461917,0.265457353213,-0.3019587445,4.07154635943,-0.516540311733,-0.270775043574,4.0022793674,-0.467449398703,-0.398611307344,3.97516805747,1.53776076378,3.37711089812,1.26258411497,-0.134588149486,-0.233215538878,4.53755672604,-0.17020651471,1.78632778944,4.23147639365,1.83879383414,2.03259304552,0.969566086951,-0.455143549714,0.0797631439135,4.38053968771,1.1517125064,3.73939456302,1.36490315356,-1.87224038442,2.16383524853,1.07771501387,-0.432572251586,0.0172096988708,4.4199224755,0.111287709035,1.79282309841,-0.596080336081,0.0779070141044,2.19325269061,-0.476770682539,0.0114910801519,-0.127698536165,4.52340280426,0.132619087976,1.88331781259,-0.577432579606,-0.0527175417539,-0.251019674813,4.49570387035,0.421622644996,-0.575135370151,3.0881646782,0.0324531585846,-0.1015477888,4.51843963806,0.306894324195,-0.304922851724,3.94025944712,0.216237650264,-0.933427906905,3.02578831023,1.10086671806,3.75330914611,1.35783232829,1.84842385377,2.17450065557,1.04590724831,1.72321865202,1.76416718325,0.921332009257,-0.466879512769,-0.253127835317,4.14853894363,-0.540276273166,-0.267282744762,3.90022052573,0.0973068641502,-0.0965590019915,4.47559159019,0.110777318285,-0.0627297372879,4.48010136005,1.61030249172,2.22898482678,0.432779190665,-0.135259985624,-0.0979765326669,4.55430400976,-0.100008361976,-0.226056001439,4.5350394342,-0.0413002821306,-0.158693068507,4.54028303616,-0.0181164685764,-0.168425545437,4.52709487882,1.80894307049,1.95146834481,0.94355372229,-0.263960224124,-0.194568726059,4.49518301124,-1.59967599236,2.03193695952,0.537469051285,0.185563288327,0.0241471688413,4.41135121425,-1.25774463542,3.55350352988,1.35253804202,-0.295845339232,-0.932346356085,3.03837008777,-0.299833319463,-0.0987306573413,4.51708759109,-0.144291505805,-0.166195494567,4.55539260298,-0.0359393763725,-1.07042363129,3.03225441319,-0.135019562269,1.76943133372,4.20641095039,0.0969694339849,-0.0792323111144,4.48799345731,0.167103264457,-0.00936207196573,4.4318518706,1.07382077724,3.74252423388,1.40696662686,0.15181945759,-0.0233264146246,4.44714335427,-0.523525616311,-0.299829364216,3.92153073532,-0.177232529579,-0.217045079289,4.53841071166,-0.0934762211093,-0.192099253559,4.54857490849,-0.0383007477965,-0.133565640937,4.54136174259,0.239061846544,-0.357125320813,4.06617434558,-0.0618123373611,-1.20469631502,3.49180457984,0.365852597865,-0.273281691812,3.75754188496,-0.151032664944,-0.318857914376,4.47425838627,-0.396838036502,-0.0377666396442,4.45429673419,-1.6428470764,3.24422161247,1.28610762683,1.71382146618,1.75426215167,0.914875037037,-1.24333819351,3.56380318358,1.39216962785,-1.65883695966,2.23698106509,0.478821179054,1.51978786763,3.39099982009,1.230821596,-1.22952731409,3.53542263209,1.45830864458,0.100006189158,1.8544505221,-0.586611471045,-1.84344195275,2.00008524675,0.943192418446,1.54007537652,3.38042677666,1.24651279658,1.84471078433,2.10691943854,0.95387517716,-1.18669758585,3.55280870545,1.46146630932,-0.0864952201916,-0.172605266434,4.55165516552,1.52794260443,3.39137848624,1.26269647538,-1.87825120091,2.14338554882,1.05201576951,-0.447776847856,0.0444224222199,4.39942437809,0.0453547154639,1.80326503978,-0.595822116513,-1.79141699079,1.87752283862,0.923234837396,1.53341999979,3.38770055548,1.23928538208,1.51672139395,3.3861490441,1.28595920874,-1.85611288582,2.20370622884,1.125835568,0.0108421580932,2.06862299884,-0.507324222145,-1.86455276914,2.11034626858,0.980408226459,1.79038935479,1.91051696515,0.966345146784,1.82508086298,1.99124046397,0.939655072072,-0.0597170949333,-0.997219336962,2.92037101485,-1.74231499875,1.75262822859,0.958117713032,1.14425659084,3.72087726152,1.39668009561,0.140981563583,1.90578643458,-0.567487287836,-1.23795658366,3.56078339499,1.41493848722,-0.074885517201,-1.182287569,3.53504164363,1.52335990499,3.36590932151,1.28737517086,-1.6688036098,2.22926907314,0.492972847233,-1.86877989326,2.09077315963,0.984698858634,-1.2813763785,3.54341854141,1.34648209526,-0.0346237360416,-1.18695970405,3.25301853503,-0.142383937825,-0.289700702473,4.50379893749,0.0608698731066,1.99732330317,-0.549276410954,0.00437468843375,-0.0984515925556,4.52690365676,-0.0300645322533,-1.18660159969,3.24048220763,-0.116009251563,1.91607868603,-0.502244275561,-1.62894637263,3.26584621358,1.28846684643,1.07366671786,3.74903722599,1.37546878295,0.0585169345288,-0.0677251038734,4.50678870136,0.996403352059,3.40289951102,0.829276471527,0.0195934751488,1.89196117196,-0.573865078537,-0.167180227898,-0.199628738952,4.5466626879,0.00800255705017,1.97280203754,-0.548279590369,0.238401351131,-0.417753358655,3.98922799664,-1.71313362862,1.71456323254,0.951068086194,-1.15700641382,3.33719468185,0.83656937871,1.6097337544,2.19242717536,0.425803351231,-1.74925877883,1.82208558674,0.897287463809,-0.0399979598811,-1.00788482625,2.93680157249,0.00944358508124,1.98392506806,-0.545667501703,1.82634195152,1.99987518738,0.928616069222,0.269443239771,-0.316488125496,4.050162755,-1.85136647284,2.00613633853,0.997436178563,0.0612010222554,-0.115529238879,4.49820999594,0.0978167896396,1.76338386082,-0.602049162817,-1.6292561198,3.25096917363,1.24692013213,-1.63504279705,3.25393550153,1.29667439029,-1.86779231972,2.07337104806,0.977900181668,-0.22754661242,-0.17883639736,4.53318758116,1.63194723814,2.23400527876,0.459600890476,1.53279492233,3.37438275814,1.22618527529,-0.262781835636,-0.996436508011,3.26756065853,1.8264514622,2.02595915001,0.916556691974,1.84891691357,2.06724247941,0.976031521095,-0.097955865355,-0.283862795461,4.49155083896,-0.2135370377,-0.263459894412,4.49124330178,0.226456776908,-0.383219070861,4.05524398105,-1.87628733641,2.12370642322,1.04839348402,-0.176283165564,1.80145009058,4.22418448241,-0.0564318325051,-1.19617994535,3.50685691962,-1.8494276161,1.9996194808,0.961600071433,-0.117999054334,-0.137204257535,4.55758525932,0.16849799907,0.00821868054507,4.43095333629,0.147201630981,1.95569971706,-0.551441616927,-0.0731475948243,-0.254685515239,4.50674915422,0.217014199089,-0.375865018769,4.07871718663,1.76542208149,1.87377483323,0.891715039004,-0.109673101675,-0.16837002857,4.55528094046,-1.69889354641,1.69050115309,0.964973006383,-0.185883699316,1.78120518642,4.23583751279,0.08522800412,2.18858022657,-0.479447209783,1.84482657603,2.06836054799,0.94821848205,-0.157131066725,-0.256725904041,4.5248231282,-0.303134226274,-0.132529326083,4.50097131691,-0.076085133199,-1.19729340809,3.50459528841,-0.158924762202,-0.132885374257,4.55660611863,1.83703055506,2.02960804751,0.940051415846,-0.0275061230146,-0.960223061166,2.86853209893,-1.65170214654,2.21351659387,0.466199316422,-0.203929757671,-0.283334768369,4.47775923878,1.8561788155,2.14135330249,1.01885235123,-1.87429985994,2.07685133878,1.00855776515,-1.2627172813,3.53423925922,1.43009876742,-1.86105773239,2.04808397866,0.965355654052,-1.72944324762,1.81106413152,0.881705105105,-1.63438778299,2.2071174319,0.448941482022,-0.347079358363,-0.0883472759865,4.48705456165,-0.441126414512,0.0445499053964,4.41125269535,0.104960980672,1.80920707176,-0.594995232319,-1.76107988455,1.83528963618,0.903379119313,-0.0901315798119,-0.112738755516,4.55185860066,1.12531534224,3.75195765995,1.33813005893,0.137918986453,1.92696015649,-0.563984341659,1.82440251319,1.99306881946,0.964774485551,-0.146787860927,-0.267341222529,4.52060112195,0.285198181035,-0.24363173687,4.06663594214,0.0689849464516,1.73168841775,-0.604938546732,-0.367630728104,-0.0746967064363,4.471677819,-1.6447444668,3.24908867341,1.27265049078,0.346640247794,-0.181054851373,3.92926708663,-1.65401287727,2.19292945907,0.466632721101,-1.21022668084,3.56487552271,1.41764929834,0.144926507218,2.06409496091,-0.507002727151,-1.82476491394,1.93567383722,0.971117963292,0.203886758246,-0.93994978172,3.0129561644,0.0844789347423,1.91804990493,-0.574435720519,1.84139993258,2.18882162214,1.07372319524,-0.468709847509,-0.407005128673,3.95734014813,-0.513996267412,-0.230584779599,4.04658426215,0.183112063472,0.0391326106203,4.41056143458,1.85472359703,2.09205185702,0.982471424071,-0.0387193659161,-0.197347612565,4.52650190434,-0.171894247112,-0.0989686807689,4.55377675332,1.09239999503,3.73537744475,1.41909140229,-0.278885082529,-0.943025498409,3.03417471768,-0.128696672305,-0.196236781738,4.55055366132,1.12628945229,3.73800359819,1.39522098057,-0.335587540747,-0.0842095010664,4.49968324326,-0.390064716233,-0.858416476866,3.17934942278,-0.29525108528,-0.926874613655,3.02060516306,-0.0432089551047,-0.970698888385,2.88046969425,1.70214729553,1.80178894909,0.857355726805,-1.84584034146,2.02641290787,0.938334604664,-0.47024456737,-0.353535230068,4.04088714754,-0.31394187835,-0.0758279345715,4.51004261686,0.168200232361,1.52981021293,-0.562141212255,-0.475709342531,-0.238739508287,4.13829193044,-1.15029865166,3.33064286905,0.826317029561,0.22801481795,-0.254965978227,4.17194701274,1.63248019402,2.21499794839,0.461463328189,-0.086498477015,-0.259416868278,4.50844782024,-1.6332150794,2.23073521192,0.459980237703,-0.880797658211,0.266555853217,1.9827606131,-0.880681692036,0.266436841503,1.9827606131,0.832869817242,0.276731478117,1.9827606131,-0.184152465059,1.37603274713,-0.343839132576,1.53014822991,1.37603274713,1.27439457786,1.53146404472,1.37603274713,1.26480864165,1.53149050641,1.37603274713,1.26504586634,1.53136069873,1.37603274713,1.26414558731,1.52720830708,1.37603274713,1.24582205923,1.52544566774,1.37603274713,1.23897877542,1.51969057003,1.37603274713,1.22766334968,-0.104349823858,1.37603274713,-0.434376728901,-0.0987306403744,1.37603274713,-0.43954763391,0.019895196572,1.37603274713,-0.497737064632,0.0189519972578,1.37603274713,-0.497491058151,0.112440740827,1.37603274713,-0.495455078277,0.131736372525,1.37603274713,-0.494464189764,0.13192957194,1.37603274713,-0.494419641072,0.248128435734,1.37603274713,-0.427841970945]);
const HEAD3_FLOOR_CLEARANCE = .02;
function head3FaceMinimumY(q,position,up){
  up.set(0,1,0).applyQuaternion(q.clone().invert());let minimum=Infinity;
  for(let i=0;i<HEAD3_FACE_SUPPORT.length;i+=3)minimum=Math.min(minimum,up.x*HEAD3_FACE_SUPPORT[i]+up.y*HEAD3_FACE_SUPPORT[i+1]+up.z*HEAD3_FACE_SUPPORT[i+2]);
  return position.y+minimum;
}

// Pure unilateral ground constraint, solved BEFORE physical neck construction.
// This rotates the rigid face minimally upward; it never lifts/repositions a rendered face.
// Boss must rebuild its physical first tangent toward requiredSocketNormal, then call
// head3SocketFrame with the resulting actual tangent for exact same-tick hit/camera poses.
export function head3GroundConstraint(head,outward,out={}){
  out.quaternion ||= new THREE.Quaternion();out.requiredSocketNormal ||= new THREE.Vector3();
  out._up ||= new THREE.Vector3();out._axis ||= new THREE.Vector3();out._delta ||= new THREE.Quaternion();out._trial ||= new THREE.Quaternion();
  out.quaternion.copy(head.quat);out.faceMinimumBeforeY=head3FaceMinimumY(out.quaternion,head.pos,out._up);
  out.groundCorrectionDegrees=0;out.feasible=out.faceMinimumBeforeY>=HEAD3_FLOOR_CLEARANCE-1e-9;
  if(!out.feasible){
    out._axis.set(0,0,1).applyQuaternion(head.quat).cross(WORLD_UP);
    if(out._axis.lengthSq()<1e-10)out._axis.set(-1,0,0).applyQuaternion(head.quat).setY(0);
    out._axis.normalize();let low=0,high=0,best=out.faceMinimumBeforeY,bestAngle=0;
    for(let step=1;step<=18;step++){
      const angle=step*Math.PI/36;out._delta.setFromAxisAngle(out._axis,angle);out._trial.copy(out._delta).multiply(head.quat);
      const minimum=head3FaceMinimumY(out._trial,head.pos,out._up);
      if(minimum>best){best=minimum;bestAngle=angle;}
      if(minimum>=HEAD3_FLOOR_CLEARANCE){high=angle;out.feasible=true;break;}low=angle;
    }
    if(out.feasible){for(let i=0;i<22;i++){const mid=(low+high)/2;out._delta.setFromAxisAngle(out._axis,mid);out._trial.copy(out._delta).multiply(head.quat);if(head3FaceMinimumY(out._trial,head.pos,out._up)>=HEAD3_FLOOR_CLEARANCE)high=mid;else low=mid;}bestAngle=high;}
    out._delta.setFromAxisAngle(out._axis,bestAngle);out.quaternion.copy(out._delta).multiply(head.quat);out.groundCorrectionDegrees=bestAngle*180/Math.PI;
  }
  out.faceMinimumY=head3FaceMinimumY(out.quaternion,head.pos,out._up);out.remainingFloorGap=Math.max(0,HEAD3_FLOOR_CLEARANCE-out.faceMinimumY);
  out._capNeutral ||= new THREE.Vector3();out._toward ||= new THREE.Quaternion();out._limited ||= new THREE.Quaternion();
  out._capNeutral.set(0,-.7659214970696194,-.6429341026315474).applyQuaternion(out.quaternion);
  out.requiredSocketNormal.copy(outward).normalize();if(out.requiredSocketNormal.lengthSq()<.5)out.requiredSocketNormal.copy(out._capNeutral);
  out._toward.setFromUnitVectors(out._capNeutral,out.requiredSocketNormal);
  const requested=2*Math.acos(Math.min(1,Math.abs(out._toward.w))),limit=35*Math.PI/180;
  out.socketNormalCorrectionDegrees=Math.max(0,requested-limit)*180/Math.PI;
  if(requested>limit){out._limited.identity().slerp(out._toward,limit/requested);out.requiredSocketNormal.copy(out._capNeutral).applyQuaternion(out._limited);}
  return out;
}

// Pure attachment contract shared by Boss's physical first tangent and this rendered asset.
// Ground support is explicit; an airborne low head must not silently inherit a ground nod.
export function head3SocketFrame(head, options = {}, out = {}) {
  return head3SpineFrame(head, options.normal || new THREE.Vector3(0,-.7659214970696194,-.6429341026315474).applyQuaternion(head.quat), out);
}

// The remodeled posterior cap has an anatomical down/back axis, rather than the old vertical bust's -Y.
// Its measured neutral axis already matches the source low-sweep neck, so the face keeps authored horizontal look.
export function head3SpineFrame(head, outward, out = {}) {
  out.position ||= new THREE.Vector3(); out.quaternion ||= new THREE.Quaternion();out.capQuaternion ||= new THREE.Quaternion();
  out.normal ||= new THREE.Vector3();out.dorsal ||= new THREE.Vector3();out.nosePosition ||= new THREE.Vector3();out.chinPosition ||= new THREE.Vector3();out.muzzlePosition ||= new THREE.Vector3();out.skullCenter ||= new THREE.Vector3();
  out._neutral ||= new THREE.Vector3();out._correction ||= new THREE.Quaternion();out._nativeFrame ||= new THREE.Quaternion();out.deformQuaternion ||= new THREE.Quaternion();
  out._ground ||= {};const ground=head3GroundConstraint(head,outward,out._ground);
  out.normal.copy(outward).normalize();out.quaternion.copy(ground.quaternion);
  out.requiredSocketNormal ||= new THREE.Vector3();out.requiredSocketNormal.copy(ground.requiredSocketNormal);
  out.groundCorrectionDegrees=ground.groundCorrectionDegrees;out.faceMinimumBeforeY=ground.faceMinimumBeforeY;out.faceMinimumY=ground.faceMinimumY;out.remainingFloorGap=ground.remainingFloorGap;out.groundFeasible=ground.feasible;
  out._neutral.set(0,-.7659214970696194,-.6429341026315474).applyQuaternion(out.quaternion);
  out._correction.setFromUnitVectors(out._neutral,out.normal);
  const requested = 2*Math.acos(Math.min(1,Math.abs(out._correction.w))), limit = 40*Math.PI/180;
  out.requestedCapBendDegrees=requested*180/Math.PI;out.faceCorrectionDegrees=ground.groundCorrectionDegrees;
  out.normalRequiresRebuild=requested>limit+1e-9;out.feasible=ground.feasible&&!out.normalRequiresRebuild;
  // Never undo a unilateral ground solve to conceal an incompatible physical neck tangent.
  // requiredSocketNormal is the explicit pre-bridge target; infeasible records remain visible.

  out.capQuaternion.copy(out._correction).multiply(out.quaternion);
  out._nativeFrame.copy(out.quaternion).multiply(HEAD3_YAW);out.deformQuaternion.copy(out._nativeFrame).invert().multiply(out._correction).multiply(out._nativeFrame);
  out.position.copy(head.pos);out.dorsal.set(0,.6429341026315472,-.7659214970696195).applyQuaternion(out.capQuaternion);
  out.nosePosition.copy(HEAD3_NOSE).applyQuaternion(out.quaternion).add(out.position);
  out.chinPosition.set(-.06798215662653596,-1.2083290098219297,3.490969786216295).applyQuaternion(out.quaternion).add(out.position);
  out.muzzlePosition.set(-.0745054575439735,-.5609347312561763,4.0336392615763055).applyQuaternion(out.quaternion).add(out.position);
  out.skullCenter.set(-.01344209219779593,.2663594981518983,2.5328547616880103).applyQuaternion(out.quaternion).add(out.position);
  out.pitch=0;out.groundWeight=0;out.noseBeforeY=out.nosePosition.y;out.targetY=.25;
  out.correctionDegrees=2*Math.acos(Math.min(1,Math.abs(out._correction.w)))*180/Math.PI;
  out.mode='remodeled-posterior-neck-flex-ground-constrained';return out;
}

const SCALE_GLSL = /* glsl */`
float dh21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
// Overlapping scales. p.x around the body (cells), p.y along the body toward the tail (cells).
// Two interleaved lattices; every scale has its own size, skew and length so no two rows repeat, and each is a
// tapering shield (broad at the root, narrowing to a blunt free tip) rather than a round tile.
// returns: x = 0 at the root .. 1 at the free edge, y = shadow line cast on the scale beneath, z = random id, w = lateral -1..1
vec4 scaleCell(vec2 p, vec2 off, float seed, out float cover){
  vec2 q = p + off; vec2 id = floor(q); vec2 f = vec2(fract(q.x) - 0.5, fract(q.y));
  float r1 = dh21(id + seed), r2 = dh21(id * 1.7 + seed + 9.3);
  f.x += (r1 - 0.5) * 0.24; f.y += (r2 - 0.5) * 0.20;
  float R = 0.64 + 0.18 * r2;
  float w = 1.05 + 0.95 * clamp(f.y, 0.0, 1.0) + 0.25 * (r1 - 0.5);       // narrows to a point at the tip
  float sx = f.x * w, sy = (f.y - 0.06) * 0.90;
  float d = (0.32 * abs(sx) + length(vec2(sx * 0.84, sy))) / R; // tapered overlapping shield, not a round inflated tile
  cover = d;
  return vec4(d, f.y, r1, f.x * 2.0);
}
vec4 scalePattern(vec2 p){
  float ca, cb; vec4 A = scaleCell(p, vec2(0.0), 0.0, ca); vec4 B = scaleCell(p, vec2(0.5, 0.5), 37.0, cb);
  // the scale rooted further headward lies on top where it reaches (roof-tile overlap)
  bool aTop = A.y > B.y;
  vec4 top = aTop ? A : B, und = aTop ? B : A; float ct = aTop ? ca : cb, cu = aTop ? cb : ca;
  vec4 s; float c; float lip = 0.0;
  if (ct < 1.0) { s = top; c = ct; } else { s = und; c = cu; lip = 1.0 - smoothstep(1.0, 1.32, ct); }   // lip: in the shadow of the scale above
  float tip = clamp(c, 0.0, 1.0);
  return vec4(tip, lip, s.z, s.w);
}`;

const SCALES_AROUND = 22, SCALE_ASPECT = 1.75;
function buildTubeGeometry(rings, radial) {
  const g = new THREE.BufferGeometry();
  const nv = rings * (radial + 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const uv = new Float32Array(nv * 2);
  const idx = [];
  // v runs in scale cells, not metres: each cell is as long as it is wide at that girth, so the scales keep their
  // proportions from the thick chest to the thin tail and through every bend (the count around is constant).
  const cells = new Float32Array(rings); let acc = 0;
  for (let i = 1; i < rings; i++) { const r = Math.max(0.10, radiusAt((i - 0.5) / (rings - 1))); acc += (DR.L / (rings - 1)) / ((2 * Math.PI * r / SCALES_AROUND) * SCALE_ASPECT); cells[i] = acc; }
  for (let i = 0; i < rings; i++) for (let j = 0; j <= radial; j++) { const k = i * (radial + 1) + j; uv[k * 2] = j / radial; uv[k * 2 + 1] = cells[i] / acc; }
  g.userData.cells = acc;
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + 1, c = a + radial + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function makeScaleMaterial({ cellsAlong = 150, around = SCALES_AROUND, physical = true, legs = false } = {}) {
  const P = physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const mat = new P({ color: 0xffffff, roughness: 0.36, metalness: 0.0, envMapIntensity: 0.85 });
  if (physical) { mat.iridescence = 0.38; mat.iridescenceIOR = 1.3; mat.iridescenceThicknessRange = [220, 480]; mat.sheen = 0.5; mat.sheenColor = new THREE.Color(0xffd6ee); mat.clearcoat = 0.35; mat.clearcoatRoughness = 0.45; mat.sheenRoughness = 0.55; }
  mat.userData.uniforms = { uScaleDim: { value: new THREE.Vector3(around, cellsAlong, legs ? 1 : 0) }, uWet: { value: 0 }, uHurt: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, mat.userData.uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTubeUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTubeUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTubeUv;\nuniform vec3 uScaleDim;\nuniform float uHurt;\nvec4 gScale; float gBelly; float gGrow;\n' + SCALE_GLSL)
      .replace('#include <map_fragment>', /* glsl */`
        {
          float u = vTubeUv.x;                      // 0 = dorsal ridge, 0.5 = belly
          float bw = abs(u - 0.5);
          float belly = uScaleDim.z > 0.5 ? 0.0 : smoothstep(0.255, 0.225, bw);
          // scales are smaller along the dorsal crest and next to the belly plates, largest on the flank
          vec2 sp = vec2(u * uScaleDim.x, vTubeUv.y * uScaleDim.y);
          sp += vec2(sin(sp.y * 0.61 + 1.3) * 0.22 + sin(sp.y * 0.23) * 0.3, sin(sp.x * 1.05 + sp.y * 0.17) * 0.20);      // rows wander: never a ruled grid
          gScale = scalePattern(sp);
          gGrow = sin(gScale.x * 21.0 + gScale.z * 6.0);
          // ventral plates: broad transverse scutes with a soft centre crease
          float py = vTubeUv.y * uScaleDim.y * 0.85;
          float pf = fract(py + 0.07 * sin(u * 60.0));
          float pedge = smoothstep(0.84, 1.0, pf) + smoothstep(0.07, 0.0, pf) * 0.6;
          float pid = dh21(vec2(floor(py), 3.0));
          float rosy = smoothstep(0.62, 1.0, dh21(vec2(gScale.z * 91.0, 2.0)));
          vec3 pearl = mix(vec3(0.74, 0.70, 0.79), vec3(0.84, 0.80, 0.87), gScale.z);        // #d8d0e6 lavender-white, scale to scale        // warm pearl white, scale to scale
          pearl = mix(pearl, vec3(0.84, 0.70, 0.78), rosy * 0.40);                               // a scatter of rose-flushed scales
          pearl *= mix(0.92, 1.02, smoothstep(0.0, 0.5, gScale.x));                              // root lies under the scale above
          pearl *= 1.0 - 0.035 * smoothstep(0.86, 1.0, gScale.x);                                 // thin worn edge
          pearl *= 0.985 + 0.015 * gGrow;
          pearl = mix(pearl, vec3(0.64, 0.53, 0.63), gScale.y * 0.16);                           // shadow line under each free edge
          float flank = smoothstep(0.16, 0.42, bw * 2.0 * 0.5 + 0.0);                            // 0 belly side .. 1 back
          pearl *= mix(0.84, 1.0, smoothstep(0.20, 0.36, bw));                                   // lower flank sits in the body's own shade
          float dorsal = smoothstep(0.075, 0.0, min(u, 1.0 - u));
          pearl = mix(pearl, pearl * vec3(0.74, 0.70, 0.78), dorsal * 0.7);                      // lilac-grey crest
          vec3 plate = mix(vec3(0.84, 0.79, 0.74), vec3(0.90, 0.85, 0.79), pid) * (0.78 + 0.22 * smoothstep(0.0, 0.45, pf));
          plate = mix(plate, vec3(0.62, 0.49, 0.54), pedge * 0.48);                              // rose-brown creases between plates
          plate *= 1.0 - 0.35 * smoothstep(0.016, 0.0, bw);                                      // centre seam
          plate = mix(plate, plate * 0.88, smoothstep(0.13, 0.19, bw));
          diffuseColor.rgb = mix(pearl, plate, belly);
          if (uScaleDim.z > 0.5) diffuseColor.rgb *= uScaleDim.z > 1.5 ? vec3(0.76, 0.72, 0.81) : vec3(0.97, 0.94, 1.0);        // limbs: charcoal scaly skin
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.92, 0.75), uHurt * 0.6);
          gBelly = belly;
        }
      `)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        float roughnessFactor = mix(0.44, 0.30, smoothstep(0.1, 0.7, gScale.x)) + gScale.y * 0.2;
        if (uScaleDim.z > 0.5) roughnessFactor = uScaleDim.z > 1.5 ? 0.62 : 0.51;
        roughnessFactor = mix(roughnessFactor, 0.46, gBelly);
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */`
        {
          // derivative tangent frame of the tube parameterisation
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          vec2 dux = dFdx(vTubeUv), duy = dFdy(vTubeUv);
          vec3 tU = normalize(dpx * duy.y - dpy * dux.y + 1e-6);     // around the body
          vec3 tV = normalize(-dpx * duy.x + dpy * dux.x + 1e-6);    // toward the tail
          float bump = (1.0 - gBelly);
          // each scale is a shallow keeled shield: it rises from its root, crowns, and turns down at the free edge
          float rise = 0.18 * smoothstep(0.0, 0.52, gScale.x) - 0.34 * smoothstep(0.78, 1.0, gScale.x) - 0.025;        // flat overlapping plates: only the free edge turns down
          vec3 nb = normal + tV * rise * bump + tU * gScale.w * 0.085 * bump * (0.4 + 0.6 * gScale.x);
          nb -= tV * gScale.y * 0.18 * bump;
          nb += tV * gGrow * 0.018 * bump;
          float pfn = fract(vTubeUv.y * uScaleDim.y * 0.85 + 0.07 * sin(vTubeUv.x * 60.0));
          nb += tV * (smoothstep(0.7, 1.0, pfn) * 0.7 - smoothstep(0.09, 0.0, pfn) * 0.7) * gBelly;
          normal = normalize(nb);
        }
      `);
  };
  return mat;
}

// Reference-conditioned body albedo only. The shared limb material and anatomical ventral
// mask remain unchanged. Preload explicitly during Game.load so the opening cannot start
// before the bitmap is decoded; import stays safe for CPU geometry/rig audits.
let referenceScutes = null, referenceScutesPromise = null;
export function prepareDragonMaterials({ cpuGeometryOnly = false } = {}) {
  if (cpuGeometryOnly) {
    if (typeof window !== 'undefined' || typeof document !== 'undefined' || !globalThis.process?.versions?.node)
      throw new Error('CPU geometry texture placeholders are forbidden in a browser');
    if (!referenceScutesPromise) {
      const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
      texture.colorSpace = THREE.SRGBColorSpace; texture.flipY = false; texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.userData.gbbCpuGeometryOnly = true; texture.needsUpdate = true;
      referenceScutes = texture; referenceScutesPromise = Promise.resolve(texture);
    }
    return referenceScutesPromise;
  }
  if (!referenceScutesPromise) referenceScutesPromise = new THREE.TextureLoader().loadAsync(new URL('../assets/materials/kangjinlong-scutes-v1.png', import.meta.url).href).then((texture) => {
    texture.colorSpace = THREE.SRGBColorSpace; texture.flipY = false; // Tube UV.v increases toward tail; image petals point down
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8; referenceScutes = texture; return texture;
  });
  return referenceScutesPromise;
}
function makeReferenceBodyMaterial({ cellsAlong, physical }) {
  if (!referenceScutes) throw new Error('Dragon body texture must be preloaded before construction');
  if (referenceScutes.userData.gbbCpuGeometryOnly && (typeof window !== 'undefined' || typeof document !== 'undefined' || !globalThis.process?.versions?.node))
    throw new Error('CPU geometry body texture cannot be rendered in a browser');
  const material = makeScaleMaterial({ cellsAlong, physical });
  const texture = referenceScutes.clone(); texture.repeat.set(3, cellsAlong / 6.5); texture.needsUpdate = true;
  material.map = texture; material.bumpMap = texture; material.bumpScale = 0.012;
  material.userData.referenceScutes = { source: 'source-conditioned-scutes-v1', approximation: 'red-channel bump, not recovered source normals', repeat: [3, cellsAlong / 6.5] };
  const originalCompile = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    originalCompile(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace(/float rosy =[\s\S]*?(?=vec3 plate =)/, `
          vec3 pearl = texture2D(map, vMapUv).rgb;
          float dorsal = 1.0 - smoothstep(0.0, 0.075, min(u, 1.0 - u));
          pearl = mix(pearl, pearl * vec3(0.74, 0.70, 0.78), dorsal * 0.7);
          `)
      .replace('float roughnessFactor = mix(0.44, 0.30, smoothstep(0.1, 0.7, gScale.x)) + gScale.y * 0.2;', 'float roughnessFactor = 0.42;')
      .replace('float bump = (1.0 - gBelly);', 'float bump = 0.0; // bitmap replaces the old flank-grid relief; original ventral relief is separate')
      .replace('normal = normalize(nb);', 'normal = normalize(mix(perturbNormalArb(-vViewPosition, normal, dHdxy_fwd(), faceDirection), normalize(nb), gBelly));');
  };
  return material;
}

// A long flat ribbon (veil fin / mane strand / tail fin blade): SEG segments, 2 verts per row.
class RibbonSet {
  constructor(count, seg, material) {
    this.count = count; this.seg = seg;
    const nv = count * (seg + 1) * 2;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(nv * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    const uv = new Float32Array(nv * 2), idx = [], aux = new Float32Array(nv);
    for (let r = 0; r < count; r++) for (let s = 0; s <= seg; s++) for (let e = 0; e < 2; e++) {
      const k = (r * (seg + 1) + s) * 2 + e; uv[k * 2] = e; uv[k * 2 + 1] = s / seg; aux[k] = (r * 0.6180339) % 1;
    }
    for (let r = 0; r < count; r++) for (let s = 0; s < seg; s++) {
      const a = (r * (seg + 1) + s) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aRnd', new THREE.BufferAttribute(aux, 1));
    g.setIndex(idx);
    this.geometry = g;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }
  // write one row: centre c, half-width vector w
  row(r, s, cx, cy, cz, wx, wy, wz) {
    const k = ((r * (this.seg + 1) + s) * 2) * 3, p = this.pos;
    p[k] = cx - wx; p[k + 1] = cy - wy; p[k + 2] = cz - wz; p[k + 3] = cx + wx; p[k + 4] = cy + wy; p[k + 5] = cz + wz;
  }
  commit() { this.geometry.attributes.position.needsUpdate = true; this.geometry.computeVertexNormals(); }
}

// Ribbon materials. kind 0 = mane lock (broad cloth-like strip: solid, feathered edges, pink-gold at the root),
// 1 = dorsal fin / sail blade (opaque lavender membrane with darker rays), 2 = tail-fan blade (lilac within, pale edge).
function veilMaterial({ opacity = 0.9, kind = 0 } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, transparent: true, opacity, depthWrite: kind !== 0, alphaTest: kind !== 0 ? 0.35 : 0, envMapIntensity: 0.5 });
  mat.userData.uniforms = { uKind: { value: kind } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, mat.userData.uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRnd;\nvarying vec2 vRUv;\nvarying float vRnd;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRUv = uv; vRnd = aRnd;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRUv;\nvarying float vRnd;\nuniform float uKind;')
      .replace('#include <map_fragment>', /* glsl */`
        {
          float x = vRUv.x, y = vRUv.y;
          float fib = 0.5 + 0.5 * sin((x * 19.0 + vRnd * 40.0) + sin(y * 6.0 + vRnd * 11.0) * 1.1);
          float fine = 0.5 + 0.5 * sin(x * 57.0 + y * 4.0 + vRnd * 7.0);
          float edge = smoothstep(0.0, 0.10, x) * smoothstep(1.0, 0.90, x);
          if (uKind < 0.5) {
            // Source locks retain a broad airy silhouette with separated fibres through their lengths.
            // Subpixel fibres converge to average coverage instead of a screen-door grid.
            float phase = x * 43.0 + vRnd * 32.0 + sin(y * 5.0 + vRnd * 8.0) * 0.25;
            float resolved = 1.0 - smoothstep(0.6, 2.4, fwidth(phase));
            float strand = mix(0.5, 0.5 + 0.5 * sin(phase), resolved);
            float bundles = mix(1.0, 0.62 + 0.38 * strand, smoothstep(0.05, 0.55, y) * 0.72);
            float end = 0.82 + 0.16 * (0.5 + 0.5 * sin(x * 29.0 + vRnd * 11.0));
            float a = edge * bundles * (1.0 - smoothstep(end - 0.09, end, y));
            vec3 base = mix(vec3(0.70, 0.64, 0.82), vec3(0.86, 0.83, 0.92), smoothstep(0.0, 0.35, y));     // lilac at the root, translucent white lengths
            base = mix(base, vec3(0.86, 0.80, 0.86), smoothstep(0.55, 1.0, y) * 0.5);
            base *= 0.96 + 0.04 * fib; base *= 0.96 + 0.04 * fine;                                           // fine lengthwise ribbing
            base = mix(base, base * vec3(0.66, 0.60, 0.70), step(0.70, vRnd) * 0.35);                       // dusky inner locks
            diffuseColor.rgb = base;
            diffuseColor.a *= a * smoothstep(0.8, 3.0, length(vViewPosition));       // a lock never curtains the lens
          } else if (uKind < 1.5) {
            // fin blade: membrane between darker rays, paler rim
            float ray = smoothstep(0.55, 0.95, abs(fract(x * 6.0 + vRnd * 3.0) - 0.5) * 2.0);
            vec3 base = mix(vec3(0.72, 0.68, 0.82), vec3(0.42, 0.38, 0.56), ray * 0.85);
            base = mix(base, vec3(0.80, 0.76, 0.85), smoothstep(0.6, 1.0, y) * 0.5);
            base *= 0.86 + 0.14 * fine;
            diffuseColor.rgb = base;
            diffuseColor.a *= edge * smoothstep(3.0, 7.5, length(vViewPosition));       // a fin never curtains the lens
          } else {
            vec3 base = mix(vec3(0.50, 0.45, 0.60), vec3(0.36, 0.32, 0.48), y) * (0.78 + 0.22 * fib);
            base = mix(base, vec3(0.80, 0.77, 0.86), smoothstep(0.30, 0.05, min(x, 1.0 - x)) * 0.85);
            diffuseColor.rgb = base;
            diffuseColor.a *= edge * smoothstep(3.0, 9.0, length(vViewPosition));
          }
        }
      `);
  };
  return mat;
}

// Simple tapered limb segment with the scale shader.
function limbSegment(len, r0, r1, mat, radial = 10) {
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 6, false);
  g.translate(0, len / 2, 0);     // origin at the proximal joint, +Y to the distal end
  const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
}

function buildClawFoot(scaleMat, clawMat) {
  // foot group: origin at the ankle, toes spread forward (+Z local) on the ground plane, y up
  const foot = new THREE.Group();
  const toes = [];
  const specs = [[-0.5, 1.15], [0.0, 1.3], [0.5, 1.15], [Math.PI, 0.7]];     // yaw, length factor (3 forward + 1 back)
  for (const [yaw, lf] of specs) {
    const toe = new THREE.Group(); toe.rotation.y = yaw; foot.add(toe);
    const L1 = 0.5 * lf, L2 = 0.42 * lf;
    const s1 = limbSegment(L1, 0.15, 0.115, scaleMat, 8); s1.rotation.x = Math.PI / 2 - 0.35; toe.add(s1);
    const k = new THREE.Group(); k.position.set(0, Math.sin(0.35) * L1, Math.cos(0.35) * L1); toe.add(k);
    const s2 = limbSegment(L2, 0.115, 0.085, scaleMat, 8); s2.rotation.x = Math.PI / 2 + 0.45; k.add(s2);
    const c = new THREE.Group(); c.position.set(0, -Math.sin(0.45) * L2, Math.cos(0.45) * L2); k.add(c);
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.55 * lf, 8, 4), clawMat);
    claw.geometry.translate(0, 0.275 * lf, 0);
    const pa = claw.geometry.attributes.position;       // curve the talon downward
    for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); pa.setZ(i, pa.getZ(i) - y * y * 0.9); }
    claw.geometry.computeVertexNormals();
    claw.rotation.x = Math.PI / 2 + 0.25; claw.castShadow = true; c.add(claw);
    toes.push({ toe, k });
  }
  foot.userData.toes = toes;
  return foot;
}

// Tall branching antlers and the translucent net-veined sails behind the skull (head-local metres: x right, y up,
// +z toward the snout). The generated head carries only short antler stubs; the recording shows beams several times
// the skull's height with a few long tines and gauzy frills between them.
function taperTube(points, r0, r1, seg = 26, radial = 7) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const pa = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { const t = i / seg; curve.getPointAt(t, c); const r = lerp(r0, r1, Math.pow(t, 0.8));
    for (let j = 0; j <= radial; j++) { const k = i * (radial + 1) + j; v.fromBufferAttribute(pa, k).sub(c).multiplyScalar(r).add(c); pa.setXYZ(k, v.x, v.y, v.z); } }
  g.computeVertexNormals();
  return g;
}
function buildCrown(soft) {
  const grp = new THREE.Group(); grp.name = 'crown';
  const horn = new THREE.MeshStandardMaterial({ color: 0xe9dde0, roughness: 0.5, metalness: 0.0, envMapIntensity: 0.9 });
  horn.onBeforeCompile = (sh) => {       // grooved, pearled beams: ridges along the grain, darker furrows, paler worn tips
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vHUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vHUv;\nfloat hh(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }')
      .replace('#include <map_fragment>', `{
        float gr = sin(vHUv.y * 6.2832 * 9.0 + sin(vHUv.x * 40.0) * 1.4) * 0.5 + 0.5;
        float kn = hh(floor(vec2(vHUv.x * 26.0, vHUv.y * 5.0)));
        diffuseColor.rgb *= mix(0.84, 1.04, gr) * (0.93 + 0.1 * kn);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.86, 0.88), smoothstep(0.7, 1.0, vHUv.x) * 0.6);
      }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.7, 0.42, sin(vHUv.y * 6.2832 * 9.0 + sin(vHUv.x * 40.0) * 1.4) * 0.5 + 0.5);');
  };
  const sail = new THREE.MeshStandardMaterial({ color: 0xf1e9ee, roughness: 0.6, side: THREE.DoubleSide, transparent: true, opacity: 1, depthWrite: false, envMapIntensity: 0.4 });
  sail.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSUv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSUv;')
      .replace('#include <map_fragment>', `{
        float ray = abs(fract(vSUv.x * 15.0 + 0.3 * sin(vSUv.y * 7.0)) - 0.5) * 2.0;
        float ring = abs(fract(vSUv.y * 11.0 + 0.25 * sin(vSUv.x * 23.0)) - 0.5) * 2.0;
        float vein = max(smoothstep(0.80, 0.97, ray), smoothstep(0.84, 0.98, ring));
        float edge = smoothstep(0.0, 0.10, vSUv.x) * smoothstep(1.0, 0.90, vSUv.x) * smoothstep(1.0, 0.78, vSUv.y) * smoothstep(0.0, 0.08, vSUv.y);
        diffuseColor.rgb *= mix(0.94, 0.72, vein);
        diffuseColor.a *= edge * mix(0.22, 0.62, vein) * smoothstep(2.0, 7.0, length(vViewPosition));
      }`);
  };
  const beam = [[0.72, 1.25, -1.05], [0.98, 2.6, -1.55], [1.26, 4.1, -1.9], [1.02, 5.7, -2.15], [1.30, 7.3, -2.5], [1.12, 8.9, -2.75]];
  const tines = [
    [[1.18, 3.7, -1.82], [1.9, 4.3, -1.95], [2.45, 5.4, -2.2]],
    [[1.06, 5.4, -2.1], [0.42, 6.2, -2.2], [0.18, 7.2, -2.5]],
    [[1.24, 6.9, -2.42], [1.85, 7.5, -2.6], [2.05, 8.4, -2.85]],
    [[0.9, 2.3, -1.45], [0.5, 3.0, -1.2], [0.42, 3.9, -1.1]],
    [[1.2, 4.6, -1.98], [1.5, 5.2, -2.6], [1.45, 6.0, -3.2]],
  ];
  for (const sx of [1, -1]) {
    const m = (pts) => pts.map((q) => [q[0] * sx, 1.25 + (q[1] - 1.25) * 0.84, q[2]]);
    const b = new THREE.Mesh(taperTube(m(beam), 0.22, 0.03, soft ? 14 : 28, 9), horn); b.castShadow = true; grp.add(b);
    for (const tn of tines) { const t = new THREE.Mesh(taperTube(m(tn), 0.12, 0.022, soft ? 6 : 12, 7), horn); t.castShadow = true; grp.add(t); }
    // sails: fans rooted behind the brow, opening up and outward between the tines
    for (const [a0, a1, R, tilt, back] of [[0.10, 0.95, 5.6, 0.42, -0.25], [0.75, 1.55, 3.9, 0.85, -0.55]]) {
      const NS = 12, NR = 6; const pos = [], uv = [], idx = [];
      for (let i = 0; i <= NS; i++) for (let j = 0; j <= NR; j++) {
        const u = i / NS, v = j / NR; const ang = lerp(a0, a1, u); const r = 0.5 + (R - 0.5) * v * (0.82 + 0.18 * Math.sin(u * Math.PI));
        // in the fan's own plane: up (cos) and outward (sin); the plane leans outward by `tilt` and sweeps back
        const up = Math.cos(ang) * r, outw = Math.sin(ang) * r;
        pos.push(sx * (0.8 + outw * Math.cos(tilt * 0.4)), 1.5 + up, -1.5 + back * r - outw * Math.sin(tilt * 0.4) * 0.6);
        uv.push(u, v);
      }
      for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) { const p0 = i * (NR + 1) + j, p1 = p0 + NR + 1; idx.push(p0, p1, p0 + 1, p1, p1 + 1, p0 + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const f = new THREE.Mesh(g, sail); f.renderOrder = 6; grp.add(f);
    }
  }
  return grp;
}

// Reference-conditioned generated forefoot (dark bronze, knuckled toes, pale talons): normalised so the sole sits at the
// origin under the wrist stump, toes toward +Z, y up. The stump rises into the pale lower leg like the recorded limb.
function buildTripoFoot(src, span = 1.5) {
  const foot = new THREE.Group();
  const m = src.clone(true); m.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m);
  const top = new THREE.Vector3(), low = new THREE.Vector3(); let nt = 0, nl = 0; const v = new THREE.Vector3();
  m.traverse((o) => { if (!o.isMesh) return; o.castShadow = true; o.frustumCulled = false; if (!o.userData.tinted) { o.userData.tinted = 1; o.material = o.material.clone(); o.material.color.setRGB(1.03, 1.0, 1.04); o.material.envMapIntensity = 0.65; } const pa = o.geometry.attributes.position; const stepN = Math.max(1, Math.floor(pa.count / 6000));
    for (let i = 0; i < pa.count; i += stepN) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
      if (v.y > box.max.y - 0.03 * (box.max.y - box.min.y) - 1e-4) { top.add(v); nt++; } if (v.y < box.min.y + 0.3 * (box.max.y - box.min.y)) { low.add(v); nl++; } } });
  if (nt) top.multiplyScalar(1 / nt); if (nl) low.multiplyScalar(1 / nl);
  const dir = Math.atan2(low.x - top.x, low.z - top.z);       // heading of the toes about Y
  const k = span / Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  const holder = new THREE.Group(); m.position.set(-top.x, -box.min.y, -top.z); holder.add(m);
  holder.rotation.y = -dir; holder.scale.setScalar(k); foot.add(holder);
  foot.userData.toes = []; foot.userData.generated = true; foot.userData.ankle = (box.max.y - box.min.y) * k * 0.93;
  foot.userData.actualAnkleLocal = new THREE.Vector3(0, (top.y - box.min.y) * k, 0);
  return foot;
}

export class Dragon {
  constructor({ headScene, clawScene, tier, state }) {
    this.state = state;                // shared spine state from boss.js: {pos:Float32Array(N*3), roll:Float32Array(N), head:{pos,quat}, legs:[...]}
    this.group = new THREE.Group(); this.group.name = 'dragon';
    const soft = tier && tier.software;
    this.sub = soft ? 1 : 2;
    this.rings = (DR.N - 1) * this.sub + 1; this.radial = soft ? 12 : 26;
    const tube = buildTubeGeometry(this.rings, this.radial);
    this.bodyMat = makeReferenceBodyMaterial({ physical: !soft, cellsAlong: tube.userData.cells });
    this.trunk = new THREE.Mesh(tube, this.bodyMat);
    this.trunk.castShadow = true; this.trunk.receiveShadow = true; this.trunk.frustumCulled = false;
    this.group.add(this.trunk);
    // per-ring frames (for attachments)
    this.fp = new Float32Array(this.rings * 3); this.ft = new Float32Array(this.rings * 3); this.fn = new Float32Array(this.rings * 3); this.fb = new Float32Array(this.rings * 3);
    this.fr = new Float32Array(this.rings);
    for (let i = 0; i < this.rings; i++) this.fr[i] = radiusAt(i / (this.rings - 1));

    // head
    this.head = new THREE.Group(); this.head.name = 'dragonHead'; this.group.add(this.head);
    if (headScene) {
      const hs = headScene; this.head3 = hs.userData.refHead === 'head3'; this.headNew = !!hs.userData.refHead;
      if (this.head3) { this._prepareHead3Jaw(hs); this._prepareRearNeckSkin(hs); }
      hs.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; if (this.headNew) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { m.envMapIntensity = 0.8; if (this.head3) { m.color.setRGB(1, 1, 1); continue; } m.color.setRGB(1.12, 1.08, 1.12);
          m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
            { vec3 c0 = diffuseColor.rgb; float l = dot(c0, vec3(0.3, 0.5, 0.2)); float purple = smoothstep(0.0, 0.10, c0.b - c0.g) * smoothstep(0.62, 0.30, l);       // the mane's dusky lilac reads navy in shade: lift it to pale lavender
              diffuseColor.rgb = mix(c0, vec3(0.74, 0.70, 0.82) * (0.7 + 0.6 * l), purple * 0.3); }`); }; m.needsUpdate = true; } } else this._prepHeadMaterial(o); } });
      this.headInner = new THREE.Group();
      if (this.head3) {
        // Measured scene-unit cut cap, not the antler bounding-box centre. Native +X+Z is snout.
        // Cap .10424 x .10965 at10.8x =1.126 x1.184m, matching the neck's1.128 x1.26m section.
        const holder = new THREE.Group(); holder.name = 'head3Socket'; this.head3Holder = holder;
        hs.position.set(0.05686019, 0.20249748, 0.06432498); holder.add(hs);
        holder.rotation.set(-0.158, -Math.PI / 4, 0); holder.scale.setScalar(10.8);
        holder.position.set(0, -0.05, -0.05); this.headInner.add(holder);
        this._head3WhiskRoots = [new THREE.Vector3(-0.327, 1.3833, 3.2835), new THREE.Vector3(0.213, 1.3833, 3.2835)];
      } else if (this.headNew) {
        // Reference-conditioned head (flight clip 27.5 s): generated facing +Z, y up, origin at its bounding-box centre.
        // The cut end of its neck stub (0, -0.427, -0.168 in model units) is seated on the spine; 5.7 m per unit makes
        // the stub as thick as the neck and the skull about 6 m from snout to mane.
        const holder = new THREE.Group(); hs.position.set(0, 0.40, 0.30); holder.add(hs); holder.scale.setScalar(5.0); holder.rotation.x = 0.16; this.headInner.add(holder);
      } else this.headInner.add(hs);
      this.head.add(this.headInner);
      this.headMesh = hs;
      // Reference head is pearl/rose skin. This bounded review transfer lifts baked
      // dark albedo only; lights, shadow maps, geometry, normal maps and physics remain real.
      this.headAlbedoTransfer = { amount: { value: .8 } };
      hs.updateWorldMatrix(true,true);
      const toneRootInverse = new THREE.Matrix4().copy(hs.matrixWorld).invert();
      hs.traverse(mesh=>{
        if(!mesh.isMesh)return;
        const native=new THREE.Matrix4().multiplyMatrices(toneRootInverse,mesh.matrixWorld);
        for(const material of(Array.isArray(mesh.material)?mesh.material:[mesh.material])){
          const oldCompile=material.onBeforeCompile,oldKey=material.customProgramCacheKey?.bind(material);
          material.onBeforeCompile=shader=>{
            oldCompile?.(shader);
            shader.uniforms.uReferenceHeadAmount=this.headAlbedoTransfer.amount;
            shader.uniforms.uReferenceHeadNative={value:native};
            shader.uniforms.uReferenceHeadNativeNormal={value:new THREE.Matrix3().getNormalMatrix(native)};
            shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform mat4 uReferenceHeadNative; uniform mat3 uReferenceHeadNativeNormal; varying vec3 vReferenceHeadNative; varying vec3 vReferenceHeadNormal;').replace('#include <begin_vertex>','#include <begin_vertex>\nvReferenceHeadNative=(uReferenceHeadNative*vec4(position,1.0)).xyz; vReferenceHeadNormal=normalize(uReferenceHeadNativeNormal*normal);');
            shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float uReferenceHeadAmount; varying vec3 vReferenceHeadNative; varying vec3 vReferenceHeadNormal;').replace('#include <roughnessmap_fragment>',`
              {
                vec3 originalSkin=diffuseColor.rgb;
                float skinLuma=dot(originalSkin,vec3(.2126,.7152,.0722));
                float redMucosa=smoothstep(.12,.28,(originalSkin.r-max(originalSkin.g,originalSkin.b))/max(skinLuma,.01));
                float eyeDistance=min(distance(vReferenceHeadNative,vec3(.021619485,.023395965,.095294558)),distance(vReferenceHeadNative,vec3(.102124777,.022363085,.021303311)));
                float eyeGuard=smoothstep(.018,.040,eyeDistance);
                float liftedLuma=min(.82,pow(max(skinLuma,.00001),.48)*.98);
                vec3 liftedSkin=originalSkin*(liftedLuma/max(skinLuma,.00001));
                // Anatomical external skin is not oral tissue merely because its baked shade is red/brown.
                // Preserve the existing transfer curve; repair coverage only over the observed pale face.
                float f=(vReferenceHeadNative.x+vReferenceHeadNative.z)*.70710678118;
                float r=(vReferenceHeadNative.x-vReferenceHeadNative.z)*.70710678118;
                vec3 nn=normalize(vReferenceHeadNormal);
                float outward=max(sign(r)*dot(nn,vec3(.70710678118,0.,-.70710678118)),nn.y);
                float nasalGuard=smoothstep(.080,.120,distance(vReferenceHeadNative,vec3(.154984801,.064089913,.167828510)));
                float externalSkin=smoothstep(-.030,.020,f)*(1.-smoothstep(.210,.240,f))
                  *smoothstep(-.095,-.065,vReferenceHeadNative.y)*(1.-smoothstep(.075,.095,vReferenceHeadNative.y))
                  *smoothstep(.10,.55,outward)*nasalGuard;
                redMucosa*=1.-externalSkin;
                float darkFeatureGuard=max(smoothstep(.015,.055,skinLuma),externalSkin);
                float weight=(1.-redMucosa)*eyeGuard*darkFeatureGuard*(1.-smoothstep(.25,.62,skinLuma))*uReferenceHeadAmount;
                diffuseColor.rgb=mix(originalSkin,liftedSkin,clamp(weight,0.,1.));
              }
              #include <roughnessmap_fragment>`);
          };
          material.customProgramCacheKey=()=>(oldKey?oldKey():'head3')+'-reference-head-albedo-exterior-skin-v2';material.needsUpdate=true;
        }
      });

      if (!this.headNew) { this.crown = buildCrown(soft); this.crown.scale.setScalar(DR.HEAD_SCALE / 6.4 * 0.56); this.crown.position.set(0, 0.75, 0.25); this.crown.rotation.x = -0.72; this.head.add(this.crown); }
    }
    // limbs
    this.limbMat = makeScaleMaterial({ cellsAlong: 13, around: 13, physical: !soft, legs: true });
    this.clawMat = new THREE.MeshStandardMaterial({ color: 0x2b2a33, roughness: 0.35, metalness: 0.2 });
    this.legs = [];
    for (let i = 0; i < 4; i++) {
      const fore = i < 2;
      const [upLen, loLen] = fore ? LEG_LENGTHS.fore : LEG_LENGTHS.hind;
      const foot = clawScene ? buildTripoFoot(clawScene) : buildClawFoot(this.limbMat, this.clawMat);
      const up = limbSegment(upLen, fore ? LEG_SURFACE_RADII.foreUpper : LEG_SURFACE_RADII.hindUpper, LEG_SURFACE_RADII.upperDistal, this.limbMat, 14);
      if (!this.limbMatLo) { this.limbMatLo = makeScaleMaterial({ cellsAlong: 13, around: 13, physical: !soft, legs: true }); this.limbMatLo.userData.uniforms.uScaleDim.value.z = 2; }
      const lo = limbSegment(loLen, LEG_SURFACE_RADII.lower, LEG_SURFACE_RADII.lowerDistal, this.limbMatLo, 12);
      // shoulder / haunch: a scaled swell that carries the limb into the flank, and a rounded elbow
      const sw = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), this.limbMat); sw.scale.setScalar(LEG_SURFACE_RADII.shoulder); sw.castShadow = true; up.add(sw);
      const el = new THREE.Mesh(new THREE.SphereGeometry(LEG_SURFACE_RADII.elbow, 12, 10), this.limbMat); el.castShadow = true; lo.add(el);
      if (!clawScene) foot.scale.setScalar(0.62);
      this.group.add(up); this.group.add(lo); this.group.add(foot);
      this.legs.push({ up, lo, foot, upLen, loLen, fore, side: i % 2 === 0 ? -1 : 1 });
    }
    // mane veils around the neck, dorsal fins along the back, tail fins
    this.veilMat = veilMaterial({ opacity: 0.84, kind: 0 });
    this.finMat = veilMaterial({ opacity: 0.86, kind: 1 });
    this.tailMat = veilMaterial({ opacity: 1.0, kind: 1 });
    const rnd = mulberry32(4242);
    this.veils = []; this.fins = []; this.tailFins = [];
    // Mane: one plume of fine tapering strands rooted on the head and the first few metres of neck; it streams back
    // along the body and hangs to the ice when she is grounded
    const NV = soft ? 20 : 38;
    for (let i = 0; i < NV; i++) {
      const kind = i % 3, sd = rnd() < 0.5 ? -1 : 1, u = 0.001 + rnd() * 0.045;
      if (kind === 0) this.veils.push({ u, ang: (rnd() - 0.5) * 1.8, len: 3.4 + rnd() * 2.2, w: 0.16 + rnd() * 0.10, ph: rnd() * 6.28, sp: 0.6 + rnd() * 0.6, rise: 1 });           // crest plumes standing over the head
      else if (kind === 1) this.veils.push({ u, ang: sd * (1.0 + rnd() * 1.0), len: 4.0 + rnd() * 2.6, w: 0.22 + rnd() * 0.14, ph: rnd() * 6.28, sp: 0.6 + rnd() * 0.6 });               // long plumes from the back of the skull
      else this.veils.push({ u: u * 0.6, ang: sd * (2.3 + rnd() * 0.7), len: 3.4 + rnd() * 1.2, w: 0.28 + rnd() * 0.10, ph: rnd() * 6.28, sp: 0.5 + rnd() * 0.4 });                        // veils hanging from the jaw line
    }
    // Fins (opaque, leaf-shaped, ribbed): a thin spike behind the neck, two tall curved blades at mid-back, and a
    // cluster of feather plumes round the head and neck. The rest of the back is a bare ridge line.
    for (const [fu, fl, fw] of [[0.25, 1.6, 0.60], [0.45, 2.1, 0.72], [0.65, 1.4, 0.52], [0.92, 1.3, 0.36], [0.95, 1.5, 0.38], [0.975, 1.2, 0.32]])
      this.fins.push({ u: fu, ang: fu > 0.9 ? (rnd() - 0.5) * 1.6 : 0, len: fl, w: fw, ph: rnd() * 6.28, sp: 0.9 + rnd() * 0.3, curve: 0.22 });
    const NP = soft ? 4 : 6;
    for (let i = 0; i < NP; i++) {
      const sd = i % 2 ? 1 : -1;
      this.fins.push({ u: 0.004 + rnd() * 0.06, ang: sd * (0.5 + rnd() * 1.5), len: 1.5 + rnd() * 1.1, w: 0.22 + rnd() * 0.12, ph: rnd() * 6.28, sp: 0.9 + rnd(), curve: 0.30, plume: 1 });
    }
    // Tail: one ribbed fan about a hero's height long on the whip end
    const NT = 5;
    for (let i = 0; i < NT; i++) {
      const a = (i - (NT - 1) / 2) / ((NT - 1) / 2);
      this.tailFins.push({ u: 0.985 - Math.abs(a) * 0.02, spread: a * 0.9, len: 1.9 - Math.abs(a) * 0.5, w: 0.20 - Math.abs(a) * 0.04, ph: rnd() * 6.28 });
    }
    this.veilSet = new RibbonSet(this.veils.length, soft ? 11 : 17, this.veilMat); this.group.add(this.veilSet.mesh);
    this.finSet = new RibbonSet(this.fins.length, 6, this.finMat); this.finSet.mesh.castShadow = true; this.group.add(this.finSet.mesh);
    this.tailSet = new CurvedTailFan(this.tailFins.length, this.tailMat); this.tailSet.mesh.castShadow = true; this.group.add(this.tailSet.mesh);
    this.veilSet.mesh.renderOrder = 6; this.finSet.mesh.renderOrder = 6; this.tailSet.mesh.renderOrder = 5;
    // whiskers: two long chains simulated in boss state (state.whisk), drawn as thin ribbons facing the camera
    this.whiskMat = new THREE.MeshStandardMaterial({ color: 0xeee6ee, roughness: 0.46, side: THREE.DoubleSide, transparent: true, opacity: 0.88 });
    this.whiskSet = new RibbonSet(2, soft ? 40 : 80, this.whiskMat); this.group.add(this.whiskSet.mesh);
    // (procedural barbels stay on: pale, simulated, long - the generated head's own are thin dark wire)
    this.shadeSet = new RibbonSet(1, 47, new THREE.MeshBasicMaterial({ color: 0x00070a, transparent: true, opacity: 0.42, depthWrite: false, fog: false })); this.shadeSet.mesh.renderOrder = 2; this.group.add(this.shadeSet.mesh);
    this.time = 0;
    this.velSmooth = new THREE.Vector3();
    if (this.head3) {
      this.manePresentation = new SkullManePresentation({ headMesh: this.headMesh, veilSet: this.veilSet, finSet: this.finSet, bodyFinCount: this.fins.filter(f => !f.plume).length, veils: this.veils, soft });
      this.group.add(this.manePresentation.cardMesh, this.manePresentation.fibreMesh);
    }
  }

  _prepareHead3Jaw(headScene) {
    // One material over the unchanged whole head: a geodesic mask has no triangle-group boundary.
    headScene.updateMatrixWorld(true);
    const inverse = new THREE.Matrix4().copy(headScene.matrixWorld).invert(), feather = 0.04;
    const stats = this.head3JawDelight = { triangles: 0, totalTriangles: 0, featherNative: feather, materialGroups: false, meshes: [] };
    headScene.traverse(mesh => {
      if (!mesh.isMesh || Array.isArray(mesh.material) || !mesh.geometry.index || mesh.userData.gbbRole==='posterior-neck' || mesh.material?.name==='head3-posterior-neck-sampled-PBR') return;
      const source = mesh.geometry, index = source.index, position = source.attributes.position;
      const native = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
      const normalNative = new THREE.Matrix3().getNormalMatrix(native), point = new THREE.Vector3(), vertexNormal = new THREE.Vector3();
      const incident = new Uint16Array(position.count), selected = new Uint16Array(position.count);
      const coords = [], lookup = new Map(), ids = new Uint32Array(position.count), vertexCoords = new Float64Array(position.count * 3);
      // UV/chart seams share a mask value through a position-only weld; geometry/UVs remain untouched.
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(native); point.toArray(vertexCoords, i * 3);
        const key = `${Math.round(point.x * 1e5)},${Math.round(point.y * 1e5)},${Math.round(point.z * 1e5)}`;
        let id = lookup.get(key); if (id === undefined) { id = coords.length / 3; lookup.set(key, id); coords.push(point.x, point.y, point.z); } ids[i] = id;
      }
      const n = coords.length / 3, degree = new Uint32Array(n), triangle = new THREE.Triangle(), center = new THREE.Vector3(), normal = new THREE.Vector3();
      let coreTriangles = 0;
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
        triangle.a.fromArray(vertexCoords, a * 3); triangle.b.fromArray(vertexCoords, b * 3); triangle.c.fromArray(vertexCoords, c * 3);
        triangle.getMidpoint(center); triangle.getNormal(normal);
        const forward = (center.x + center.z) * Math.SQRT1_2;
        const core = forward > 0.02 && center.y < -0.145 - 0.06 * forward && normal.y < -0.15;
        if (core) coreTriangles++;
        for (const vertex of [a, b, c]) { incident[vertex]++; if (core) selected[vertex]++; degree[ids[vertex]] += 2; }
      }
      if (!coreTriangles) return;
      const offsets = new Uint32Array(n + 1); for (let i = 0; i < n; i++) offsets[i + 1] = offsets[i] + degree[i];
      const cursor = offsets.slice(), neighbors = new Uint32Array(offsets[n]), lengths = new Float32Array(offsets[n]);
      const edge = (a, b) => { const k = cursor[a]++; neighbors[k] = b; lengths[k] = Math.hypot(coords[a * 3] - coords[b * 3], coords[a * 3 + 1] - coords[b * 3 + 1], coords[a * 3 + 2] - coords[b * 3 + 2]); };
      for (let i = 0; i < index.count; i += 3) { const a = ids[index.getX(i)], b = ids[index.getX(i + 1)], c = ids[index.getX(i + 2)]; edge(a, b); edge(a, c); edge(b, a); edge(b, c); edge(c, a); edge(c, b); }
      const distance = new Float64Array(n); distance.fill(Infinity); const heap = [];
      const push = (id, d) => { let i = heap.length; heap.push([id, d]); while (i > 0) { const p = (i - 1) >> 1; if (heap[p][1] <= d) break; heap[i] = heap[p]; i = p; } heap[i] = [id, d]; };
      const pop = () => { const result = heap[0], last = heap.pop(); if (heap.length) { let i = 0; while (true) { let j = i * 2 + 1; if (j >= heap.length) break; if (j + 1 < heap.length && heap[j + 1][1] < heap[j][1]) j++; if (heap[j][1] >= last[1]) break; heap[i] = heap[j]; i = j; } heap[i] = last; } return result; };
      for (let i = 0; i < position.count; i++) if (incident[i] > 0 && selected[i] === incident[i] && distance[ids[i]] !== 0) { distance[ids[i]] = 0; push(ids[i], 0); }
      while (heap.length) { const [id, d] = pop(); if (d !== distance[id]) continue;
        for (let j = offsets[id]; j < offsets[id + 1]; j++) { const candidate = d + lengths[j], other = neighbors[j]; if (candidate < feather && candidate < distance[other]) { distance[other] = candidate; push(other, candidate); } }
      }
      const weights = new Float32Array(position.count);
      for (let i = 0; i < position.count; i++) {
        point.fromArray(vertexCoords, i * 3); vertexNormal.fromBufferAttribute(source.attributes.normal, i).applyMatrix3(normalNative).normalize();
        const forward = (point.x + point.z) * Math.SQRT1_2, d = distance[ids[i]];
        // Continuous broad external-surface guards keep the cap, eyes and upward-facing oral floor unchanged.
        const guard = smoothstep(-0.02, 0.035, forward) * (1 - smoothstep(-0.12, -0.095, point.y)) * smoothstep(-0.05, 0.25, -vertexNormal.y);
        weights[i] = Number.isFinite(d) ? (1 - smoothstep(0, feather, d)) * guard : 0;
      }
      const original = mesh.material, repaired = original.clone();
      repaired.name = (original.name || 'head3') + '-external-jaw-delight';
      repaired.onBeforeCompile = shader => {
        shader.uniforms.uHead3Native = { value: native };
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uHead3Native; varying vec3 vHead3Native; attribute float aHead3JawWeight; varying float vHead3JawWeight;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHead3Native = (uHead3Native * vec4(position, 1.0)).xyz; vHead3JawWeight = aHead3JawWeight;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHead3Native; varying float vHead3JawWeight;')
          .replace('#include <map_fragment>', `#include <map_fragment>
            {
              vec3 albedo = max(diffuseColor.rgb, vec3(0.0001));
              float luma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
              // Invert baked low exposure while retaining the original hue ratios, scale joins and every PBR map.
              float corrected = min(0.82, pow(luma, 0.40) * 1.45);
              vec3 lifted = albedo * (corrected / max(luma, 0.001));
              float mucosa = smoothstep(0.25, 0.5, (albedo.r - max(albedo.g, albedo.b)) / max(luma, 0.01));
              float bakedShade = 1.0 - smoothstep(0.30, 0.60, luma);
              diffuseColor.rgb = mix(albedo, lifted, (1.0 - mucosa) * bakedShade * vHead3JawWeight);
            }`);
      };
      repaired.customProgramCacheKey = () => 'head3-external-jaw-delight-geodesic-v2';
      const geometry = source.clone(); geometry.setAttribute('aHead3JawWeight', new THREE.BufferAttribute(weights, 1));
      mesh.geometry = geometry; mesh.material = repaired;
      let affected = 0; for (let i = 0; i < index.count; i += 3) if (weights[index.getX(i)] > 0 || weights[index.getX(i + 1)] > 0 || weights[index.getX(i + 2)] > 0) affected++;
      stats.triangles += affected; stats.totalTriangles += index.count / 3;
      stats.meshes.push({ name: mesh.name, coreTriangles, affectedTriangles: affected, nativeFromMesh: native.toArray(), sameMaps: repaired.map === original.map && repaired.normalMap === original.normalMap && repaired.roughnessMap === original.roughnessMap && repaired.metalnessMap === original.metalnessMap, originalIndexUnchanged: geometry.index.count === source.index.count });
    });
  }

  _prepHeadMaterial(mesh) {
    // keep the generated PBR maps; clip the neck below the seat plane (shader discard keeps the mesh intact)
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      m.color.setRGB(1.30, 1.25, 1.27);     // the footage shows the head as pale as the body under this light
      m.userData.uniforms = { uCut: { value: new THREE.Vector4(0, -0.7071, -0.7071, 0.262) } };
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, m.userData.uniforms);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRaw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRaw = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRaw;\nuniform vec4 uCut;')
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (dot(vRaw, uCut.xyz) > uCut.w && vRaw.z < 0.05 && vRaw.y < 0.02) discard;');
      };
      m.needsUpdate = true;
    }
  }



  _prepareRearNeckSkin(root) {
    root.updateMatrixWorld(true);const inverse=new THREE.Matrix4().copy(root.matrixWorld).invert();this.rearNeckSkin=[];
    root.traverse(mesh=>{if(!mesh.isMesh || !(mesh.userData.gbbRole==='posterior-neck'||mesh.material?.name==='head3-posterior-neck-sampled-PBR'))return;
      const geometry=mesh.geometry.clone(),position=geometry.attributes.position,uv=geometry.attributes.uv,ids=new Uint32Array([...new Set(geometry.index.array)]),native=new Float64Array(ids.length*3),rows=new Uint8Array(ids.length),point=new THREE.Vector3(),matrix=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld),toMesh=matrix.clone().invert(),groups=new Map();
      for(let k=0;k<ids.length;k++){const i=ids[k];point.fromBufferAttribute(position,i).applyMatrix4(matrix).toArray(native,k*3);rows[k]=Math.round(Math.min(1,Math.max(0,uv.getY(i)))*24);const key=[point.x,point.y,point.z].map(v=>Math.round(v*1e8)).join(',');if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i);}
      const pf=new Float32Array(position.count*3),nf=new Float32Array(position.count*3),sourceNormal=geometry.attributes.normal;
      for(let i=0;i<position.count;i++){point.fromBufferAttribute(position,i).toArray(pf,i*3);point.fromBufferAttribute(sourceNormal,i).toArray(nf,i*3);}
      geometry.setAttribute('position',new THREE.BufferAttribute(pf,3).setUsage(THREE.DynamicDrawUsage));geometry.setAttribute('normal',new THREE.BufferAttribute(nf,3).setUsage(THREE.DynamicDrawUsage));
      mesh.geometry=geometry;geometry.computeBoundingSphere();geometry.boundingSphere.radius+=toMesh.getMaxScaleOnAxis()*.20;
      this.rearNeckSkin.push({mesh,geometry,ids,native,rows,toMesh,restNormals:geometry.attributes.normal.array.slice(),duplicates:[...groups.values()].filter(g=>g.length>1)});
    });
  }
  _updateRearNeckSkin(socket) {
    if(!this.rearNeckSkin?.length)return;
    const q=socket.deformQuaternion,last=this._rearNeckLast;
    if(last&&q.x===last.x&&q.y===last.y&&q.z===last.z&&q.w===last.w)return;
    (this._rearNeckLast ||= new THREE.Quaternion()).copy(q);
    const quats=this._rearNeckQuats ||= Array.from({length:25},()=>new THREE.Quaternion()),identity=new THREE.Quaternion();
    for(let i=0;i<25;i++)quats[i].slerpQuaternions(identity,q,Math.sin(i/24*Math.PI/2)**2);
    const point=new THREE.Vector3(),normal=new THREE.Vector3();
    for(const data of this.rearNeckSkin){const {geometry,ids,native,rows,toMesh}=data,p=geometry.attributes.position;
      for(let k=0;k<ids.length;k++){if(rows[k]===0)continue;point.fromArray(native,k*3).sub(HEAD3_CUT).applyQuaternion(quats[rows[k]]).add(HEAD3_CUT).applyMatrix4(toMesh);p.setXYZ(ids[k],point.x,point.y,point.z);}
      geometry.computeVertexNormals();const n=geometry.attributes.normal;
      for(const group of data.duplicates){normal.set(0,0,0);for(const i of group)normal.add(_a.fromBufferAttribute(n,i));normal.normalize();for(const i of group)n.setXYZ(i,normal.x,normal.y,normal.z);}
      for(let k=0;k<ids.length;k++)if(rows[k]===0){const i=ids[k];n.setXYZ(i,data.restNormals[i*3],data.restNormals[i*3+1],data.restNormals[i*3+2]);}
      p.needsUpdate=true;n.needsUpdate=true;
    }
  }

  _head3SocketMode(socket) {
    if (!this.head3Holder || this._socketActive === !!socket) return;
    this._socketActive = !!socket;
    if (socket) {
      this.headMesh.position.copy(HEAD3_CUT).negate();
      this.head3Holder.position.set(0, 0, 0); this.head3Holder.quaternion.copy(HEAD3_YAW);
      // Old measured lip points transformed rigidly into the new native cut frame, not re-guessed.
      this._head3WhiskRoots = [new THREE.Vector3(-.3404420921977958,-.2439976340653809,4.358797460020834),new THREE.Vector3(.1995579078022035,-.2439976340653809,4.358797460020835)];
      this.head3Attachment = { cutCenterNative: HEAD3_CUT.toArray(), scale: HEAD3_SCALE, nativeYaw: -Math.PI / 4, normalLocal: [0,-.7659214970696194,-.6429341026315474], profileLength: 0, cameraCapsule: {"a":[-.01344209219779623,.3922342459338907,1.7428196055899918],"b":[-.013442092197795632,.14048475036990588,3.3228899177860285],"radius":2.1314660155160423,"frame":"headInner.matrixWorld","method":"Rigid transform of same previously fitted facial vertex set; no enlarged radius."} };
    } else {
      this.headMesh.position.set(.05686019, .20249748, .06432498);
      this.head3Holder.position.set(0, -.05, -.05); this.head3Holder.rotation.set(-.158, -Math.PI / 4, 0);
      this._head3WhiskRoots = [new THREE.Vector3(-.327, 1.3833, 3.2835), new THREE.Vector3(.213, 1.3833, 3.2835)];
      this.head3Attachment = null;
    }
  }

  // Visual shaping of the sampled spine: (1) corners of the simulated trail are rounded with a wide triangular kernel
  // (never a polyline), (2) a travelling serpentine wave rides along the body - broad in flight, slight when grounded.
  _shapeSpine() {
    const n = this.rings, fp = this.fp, ds = DR.L / (n - 1);
    const tmp = this._tmp || (this._tmp = new Float32Array(n * 3)), pre = this._pre || (this._pre = new Float64Array((n + 1) * 3));
    const W = Math.round(3.4 / ds);
    for (let pass = 0; pass < 2; pass++) {
      for (let c = 0; c < 3; c++) { pre[c] = 0; }
      for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) pre[(k + 1) * 3 + c] = pre[k * 3 + c] + fp[k * 3 + c];
      for (let k = 0; k < n; k++) {
        const r = Math.max(0, Math.min(W, Math.floor(k * 0.7), n - 1 - k));
        const a = k - r, b = k + r + 1, inv = 1 / (b - a);
        for (let c = 0; c < 3; c++) tmp[k * 3 + c] = (pre[b * 3 + c] - pre[a * 3 + c]) * inv;
      }
      fp.set(tmp);
    }
    const lie = this.lie || 0;
    if (lie > 0.01) for (let k = 1; k < n; k++) { const u = k / (n - 1), e = smoothstep(0.02, 0.14, u) * lie; const ka = Math.max(0, k - 2), kb = Math.min(n - 1, k + 2);
      let lx = tmp[kb * 3 + 2] - tmp[ka * 3 + 2], lz = -(tmp[kb * 3] - tmp[ka * 3]); const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
      const tc = Math.max(0, u - 0.62); const sw = Math.sin(2 * Math.PI * (k * ds) / 20.0 + 0.7) * 1.3 * e + tc * tc * 34.0 * e; fp[k * 3] += lx * sw; fp[k * 3 + 2] += lz * sw; fp[k * 3 + 1] = lerp(fp[k * 3 + 1], this.fr[k] * 0.80, e); }
    const amp = this.wave ?? 1.2; if (amp < 0.02) return;
    const lam = 9.5, om = 2 * Math.PI * 5.2 / lam, tm = this.time;
    for (let k = 1; k < n; k++) {
      const u = k / (n - 1), ka = Math.max(0, k - 2), kb = Math.min(n - 1, k + 2);
      let tx = tmp[kb * 3] - tmp[ka * 3], ty = tmp[kb * 3 + 1] - tmp[ka * 3 + 1], tz = tmp[kb * 3 + 2] - tmp[ka * 3 + 2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      let lx = tz, lz = -tx; const ll = Math.hypot(lx, lz); if (ll < 0.2) continue; lx /= ll; lz /= ll;       // horizontal, across the body
      const env = smoothstep(0.03, 0.20, u) * (1 - 0.45 * smoothstep(0.8, 1.0, u)) * amp;
      const ph = 2 * Math.PI * (k * ds) / lam - om * tm;
      const sw = Math.sin(ph) * env, lift = Math.cos(ph * 0.5 + 1.0) * env * 0.35 * (this.waveLift ?? 1);
      fp[k * 3] += lx * sw; fp[k * 3 + 2] += lz * sw; fp[k * 3 + 1] = Math.max(fp[k * 3 + 1] + lift, Math.min(tmp[k * 3 + 1], this.fr[k] * 0.8));
    }
  }

  // A backwards-facing head can leave a sub-radius hairpin in the sampled neck.
  // Bridge only that local turn; endpoints, the rest of the visual spine and simulation nodes stay fixed.
  _repairNeck() {
    const fp = this.fp, ds = DR.L / (this.rings - 1), join = Math.min(this.rings - 3, Math.round(5.5 / ds));
    const cache = this._neckBridge || (this._neckBridge = {
      samples: new Float32Array(257 * 3), arc: new Float32Array(257), original: new Float32Array((join + 1) * 3),
      a: new THREE.Vector3(), z: new THREE.Vector3(), start: new THREE.Vector3(), tail: new THREE.Vector3(),
      chord: new THREE.Vector3(), up: new THREE.Vector3(), mid: new THREE.Vector3(),
      p1: new THREE.Vector3(), p2: new THREE.Vector3(), p3: new THREE.Vector3(), p4: new THREE.Vector3(),
    });
    const { a, z, start, tail, chord, up, mid, p1, p2, p3, p4, samples, arc, original } = cache;
    a.fromArray(fp); z.fromArray(fp, join * 3); chord.copy(z).sub(a);
    const distance = chord.length();
    this.neckRepair = { weight: 0, joinRing: join, maxDisplacement: 0 };
    if (distance < 1) return;
    chord.multiplyScalar(1 / distance);
    start.set(0, 0, -1).applyQuaternion(this.state.head.quat).normalize();
    const weight = smoothstep(0.35, -0.65, start.dot(chord));
    if (weight < 0.001) return;
    tail.fromArray(fp, (join + 2) * 3).sub(_q.fromArray(fp, (join - 2) * 3)).normalize();
    if (tail.lengthSq() < 0.5) tail.copy(chord);
    up.copy(WORLD_UP).addScaledVector(chord, -chord.y);
    if (up.lengthSq() < 0.04) up.set(1, 0, 0).addScaledVector(chord, -chord.x);
    up.normalize();
    const control = Math.min(1.1, distance * 0.25), middleControl = Math.min(1, distance * 0.25);
    mid.copy(a).addScaledVector(start, Math.min(0.4, distance * 0.1)).addScaledVector(up, Math.min(1.5, distance * 0.35));
    p1.copy(a).addScaledVector(start, control); p2.copy(mid).addScaledVector(chord, -middleControl);
    p3.copy(mid).addScaledVector(chord, middleControl); p4.copy(z).addScaledVector(tail, -control);
    for (let i = 0; i <= 256; i++) {
      const second = i > 128, t = second ? (i - 128) / 128 : i / 128, s = 1 - t;
      const q0 = second ? mid : a, q1 = second ? p3 : p1, q2 = second ? p4 : p2, q3 = second ? z : mid;
      const j = i * 3;
      samples[j] = s * s * s * q0.x + 3 * s * s * t * q1.x + 3 * s * t * t * q2.x + t * t * t * q3.x;
      samples[j + 1] = s * s * s * q0.y + 3 * s * s * t * q1.y + 3 * s * t * t * q2.y + t * t * t * q3.y;
      samples[j + 2] = s * s * s * q0.z + 3 * s * s * t * q1.z + 3 * s * t * t * q2.z + t * t * t * q3.z;
      arc[i] = i ? arc[i - 1] + Math.hypot(samples[j] - samples[j - 3], samples[j + 1] - samples[j - 2], samples[j + 2] - samples[j - 1]) : 0;
    }
    original.set(fp.subarray(0, (join + 1) * 3));
    let cursor = 1, maxDisplacement = 0;
    for (let k = 1; k < join; k++) {
      const want = arc[256] * k / join;
      while (cursor < 256 && arc[cursor] < want) cursor++;
      const f = (want - arc[cursor - 1]) / Math.max(1e-6, arc[cursor] - arc[cursor - 1]), j = cursor * 3;
      for (let c = 0; c < 3; c++) fp[k * 3 + c] = lerp(samples[j - 3 + c], samples[j + c], f);
      maxDisplacement = Math.max(maxDisplacement, Math.hypot(fp[k * 3] - original[k * 3], fp[k * 3 + 1] - original[k * 3 + 1], fp[k * 3 + 2] - original[k * 3 + 2]));
    }
    const blend = Math.min(weight, 2.5 / Math.max(maxDisplacement, 1e-6));
    for (let k = 1; k < join; k++) for (let c = 0; c < 3; c++) fp[k * 3 + c] = lerp(original[k * 3 + c], fp[k * 3 + c], blend);
    this.neckRepair = { weight: blend, joinRing: join, maxDisplacement: maxDisplacement * blend, bridgeArc: arc[256] };
  }

  // Sample the spine at ring k (with Catmull-Rom subdivision between nodes) -> _p
  _spine(k, out) {
    const P = this.state.pos, N = DR.N;
    const f = k / this.sub; let i = Math.floor(f); let t = f - i; if (i >= N - 1) { i = N - 2; t = 1; }
    const i0 = Math.max(0, i - 1), i1 = i, i2 = i + 1, i3 = Math.min(N - 1, i + 2);
    const t2 = t * t, t3 = t2 * t;
    for (let c = 0; c < 3; c++) {
      const p0 = P[i0 * 3 + c], p1 = P[i1 * 3 + c], p2 = P[i2 * 3 + c], p3 = P[i3 * 3 + c];
      out.setComponent(c, 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3));
    }
    return out;
  }

  // world-space frame at body parameter u (0..1): position p, tangent t (toward head), normal n (dorsal), binormal b (left->right)
  frameAt(u, p, t, n, b) {
    const k = clamp(Math.round(u * (this.rings - 1)), 0, this.rings - 1) * 3;
    p.set(this.fp[k], this.fp[k + 1], this.fp[k + 2]);
    if (t) t.set(this.ft[k], this.ft[k + 1], this.ft[k + 2]);
    if (n) n.set(this.fn[k], this.fn[k + 1], this.fn[k + 2]);
    if (b) b.set(this.fb[k], this.fb[k + 1], this.fb[k + 2]);
    return p;
  }

  // A restarted encounter must not inherit the previous flight's Verlet momentum or visual clock.
  resetVisuals() {
    this.time = 0; this.velSmooth.set(0, 0, 0);
    for (const f of this.veils) delete f.sim;
  }

  update(dt, camera) {
    this.time += dt;
    const st = this.state, rings = this.rings, radial = this.radial;
    // frames
    let pnx = 0, pny = 1, pnz = 0, ptx = 0, pty = 0, ptz = 1;
    for (let k = 0; k < rings; k++) {
      this._spine(k, _p);
      this.fp[k * 3] = _p.x; this.fp[k * 3 + 1] = _p.y; this.fp[k * 3 + 2] = _p.z;
    }
    const socket = this.head3 ? head3SpineFrame(st.head, st.head.socket?.normal || _a.set(0,-.7659214970696194,-.6429341026315474).applyQuaternion(st.head.quat), this._socketFrame ||= {}) : null;
    this._head3SocketMode(socket);
    if (socket) {
      // One physical centerline owns this creature. Mixing it with an unrelated smoothed curve creates
      // a hidden high-curvature hinge where the blend begins, even if both input curves are valid.
      this.neckRepair = { weight: 0, physicalSocket: true };
    } else { this._shapeSpine(); this._repairNeck(); }
    for (let k = 0; k < rings; k++) {
      const ka = Math.max(0, k - 1), kb = Math.min(rings - 1, k + 1);
      _t.set(this.fp[ka * 3] - this.fp[kb * 3], this.fp[ka * 3 + 1] - this.fp[kb * 3 + 1], this.fp[ka * 3 + 2] - this.fp[kb * 3 + 2]);
      if (_t.lengthSq() < 1e-12) _t.set(ptx, pty, ptz); else _t.normalize();
      if (k === 0 && socket) _t.copy(socket.normal).negate();
      if (k === 0) {
        // Seed the dorsal side from world up; a vertical first tangent uses a deterministic perpendicular.
        if (socket) _n.copy(socket.dorsal).addScaledVector(_t, -socket.dorsal.dot(_t));
        else _n.copy(WORLD_UP).addScaledVector(_t, -_t.y);
        if (_n.lengthSq() < 1e-8) _n.set(1, 0, 0).addScaledVector(_t, -_t.x);
      } else {
        // Transport the unrolled frame by the shortest tangent rotation, without a world-up pole flip.
        _n.set(pnx, pny, pnz);
        _q.set(ptx, pty, ptz);
        if (_q.dot(_t) < -1 + 1e-6) _quat.setFromAxisAngle(_n, Math.PI);
        else _quat.setFromUnitVectors(_q, _t);
        _n.applyQuaternion(_quat);
      }
      _n.addScaledVector(_t, -_n.dot(_t)).normalize();
      // Save the unrolled frame. State roll is absolute at this ring, so it must not feed the next transport.
      pnx = _n.x; pny = _n.y; pnz = _n.z; ptx = _t.x; pty = _t.y; ptz = _t.z;
      const roll = st.roll[Math.min(DR.N - 1, Math.round(k / this.sub))] * (socket ? smoothstep(0, 1.6, k * DR.L / (rings - 1)) : 1);
      if (roll !== 0) { _b.crossVectors(_t, _n); _n.multiplyScalar(Math.cos(roll)).addScaledVector(_b, Math.sin(roll)); }
      _b.crossVectors(_t, _n).normalize();
      this.ft[k * 3] = _t.x; this.ft[k * 3 + 1] = _t.y; this.ft[k * 3 + 2] = _t.z;
      this.fn[k * 3] = _n.x; this.fn[k * 3 + 1] = _n.y; this.fn[k * 3 + 2] = _n.z;
      this.fb[k * 3] = _b.x; this.fb[k * 3 + 1] = _b.y; this.fb[k * 3 + 2] = _b.z;
    }
    // trunk vertices
    const pos = this.trunk.geometry.attributes.position.array, nor = this.trunk.geometry.attributes.normal.array;
    let v = 0;
    for (let k = 0; k < rings; k++) {
      const r = this.fr[k];
      const px = this.fp[k * 3], py = this.fp[k * 3 + 1], pz = this.fp[k * 3 + 2];
      const nx = this.fn[k * 3], ny = this.fn[k * 3 + 1], nz = this.fn[k * 3 + 2];
      const bx = this.fb[k * 3], by = this.fb[k * 3 + 1], bz = this.fb[k * 3 + 2];
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        // slightly taller than wide, flatter belly
        const ca2 = ca * ca;
        // egg-shaped section: a raised dorsal ridge, full flanks low on the body, a broad flattened belly
        const rr = r * (ca > 0 ? 1.10 + 0.20 * ca2 * ca2 * ca2 * ca2 : 0.80 + 0.06 * (1 - ca2));
        const rs = r * (0.94 + 0.12 * (ca < 0.2 ? Math.min(1, (0.2 - ca) / 0.7) : 0));
        const radialN = ca * rr, radialB = sa * rs; // The remodeled cap matches this body section.
        const ox = nx * radialN + bx * radialB, oy = ny * radialN + by * radialB, oz = nz * radialN + bz * radialB;
        pos[v] = px + ox; pos[v + 1] = py + oy; pos[v + 2] = pz + oz;
        const il = 1 / Math.hypot(nx * ca + bx * sa, ny * ca + by * sa, nz * ca + bz * sa);
        nor[v] = (nx * ca + bx * sa) * il; nor[v + 1] = (ny * ca + by * sa) * il; nor[v + 2] = (nz * ca + bz * sa) * il;
        v += 3;
      }
    }
    if (socket) {
      // The tapered cut is not circular: normals follow the actual swept surface, including its axial slope.
      const W = radial + 1, end = Math.min(rings - 1, Math.ceil(1.8 / (DR.L / (rings - 1))));
      for (let k = 0; k <= end; k++) for (let j = 0; j <= radial; j++) {
        const a = Math.max(0, k - 1) * W + j, b = Math.min(rings - 1, k + 1) * W + j;
        const left = k * W + (j + radial - 1) % radial, right = k * W + (j + 1) % radial;
        _a.fromArray(pos, b * 3).sub(_c.fromArray(pos, a * 3));
        _d.fromArray(pos, right * 3).sub(_e.fromArray(pos, left * 3));
        _n.crossVectors(_a, _d).normalize().toArray(nor, (k * W + j) * 3);
      }
    }
    this.trunk.geometry.attributes.position.needsUpdate = true; this.trunk.geometry.attributes.normal.needsUpdate = true;

    // head seat
    this.head.position.copy(st.head.pos); this.head.quaternion.copy(st.head.quat);
    if (this.headInner) {
      const S = DR.HEAD_SCALE;
      this.headInner.scale.setScalar(this.headNew ? 1 : S / 0.5099835);     // seed head: glTF node carries 0.51 scale; S is in raw mesh units
      // jaw / roar: pitch the whole head slightly around the seat
      this.headInner.rotation.x = -(st.head.nod || 0) + (this.headNew ? 0.42 * (this.lie || 0) : 0);
      if (socket) {
        this.head.quaternion.copy(socket.quaternion); this.headInner.quaternion.identity();
        this.headPose = { rotationX: socket.pitch, groundWeight: socket.groundWeight, noseBeforeY: socket.noseBeforeY, noseY: socket.nosePosition.y, targetY: socket.targetY, terminalNormal: socket.normal.toArray(), faceForward: new THREE.Vector3(0,0,1).applyQuaternion(socket.quaternion).toArray(), authoredForward: new THREE.Vector3(0,0,1).applyQuaternion(st.head.quat).toArray(), faceCorrectionDegrees: socket.faceCorrectionDegrees, requestedCapBendDegrees: socket.requestedCapBendDegrees, capBendDegrees: socket.correctionDegrees, chinY: socket.chinPosition.y, muzzleY: socket.muzzlePosition.y, posteriorNeck: true, groundCorrectionDegrees: socket.groundCorrectionDegrees, faceMinimumY: socket.faceMinimumY, remainingFloorGap: socket.remainingFloorGap, normalRequiresRebuild: socket.normalRequiresRebuild, feasible: socket.feasible };
      } else if (this.head3) {
        // Fit this asset's low snout to the ground by rotating around its cut socket, never translating the joint.
        const base = this.headInner.rotation.x, weight = smoothstep(7, 3, st.head.pos.y);
        const yAxis = _a.set(0, 1, 0).applyQuaternion(st.head.quat).y;
        const zAxis = _c.set(0, 0, 1).applyQuaternion(st.head.quat).y;
        const height = angle => st.head.pos.y + yAxis * (1.22 * Math.cos(angle) - 3.4 * Math.sin(angle)) + zAxis * (1.22 * Math.sin(angle) + 3.4 * Math.cos(angle));
        const before = height(base), target = 0.25, limit = Math.min(1.25, base + 1.05);
        let chosen = base;
        if (weight > 0 && before > target && height(limit) < before) {
          let lo = base, hi = limit;
          if (height(hi) < target) { for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (height(mid) > target) lo = mid; else hi = mid; } }
          chosen = lerp(base, hi, weight);
        }
        this.headInner.rotation.x = chosen;
        this.headPose = { rotationX: chosen, groundWeight: weight, noseBeforeY: before, noseY: height(chosen), targetY: target };
      }
      this.headInner.position.y = this.headNew && !this.head3 ? -1.3 * (this.lie || 0) : 0;      // downed: the head rests on the ice
    }
    if (socket) this._updateRearNeckSkin(socket);
    { const SS = this.shadeSet, step = (rings - 1) / SS.seg;      // contact shade: as wide as the body where it lies or skims, gone once it is a few metres up
      for (let i = 0; i <= SS.seg; i++) { const k = Math.min(rings - 1, Math.round(i * step)); const x = this.fp[k * 3], y = this.fp[k * 3 + 1], z = this.fp[k * 3 + 2], r = this.fr[k];
        let bx = this.fb[k * 3], bz = this.fb[k * 3 + 2]; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl;
        const w = r * 1.25 * Math.max(0, 1 - Math.max(0, y - r) / 3.5); SS.row(0, i, x - 0.5, 0.045, z - 0.2, bx * w, 0, bz * w); }
      SS.geometry.attributes.position.needsUpdate = true; }
    this._updateLegs(dt);
    this._updateRibbons(dt, camera);
  }

  _updateLegs(dt) {
    const st = this.state;
    for (let i = 0; i < 4; i++) {
      const leg = this.legs[i], ls = st.legs[i];
      if (ls.pose) {
        const pose = ls.pose;
        if (!pose.valid) throw new Error('Cannot draw an invalid physical dragon leg pose');
        leg.up.position.copy(pose.hip); leg.up.quaternion.setFromUnitVectors(WORLD_UP, _d.copy(pose.knee).sub(pose.hip).normalize());
        leg.lo.position.copy(pose.knee); leg.lo.quaternion.setFromUnitVectors(WORLD_UP, _d.copy(pose.ankle).sub(pose.knee).normalize());
        leg.foot.position.copy(pose.root); leg.foot.quaternion.copy(pose.quaternion);
        const grip = ls.grip || 0;
        for (const t of leg.foot.userData.toes) { t.k.rotation.x = grip * .9 + (ls.planted > .5 ? 0 : .35); t.toe.rotation.x = ls.planted > .5 ? 0 : .3 - grip * .2; }
        continue;
      }
      const u = leg.fore ? DR.FORE_U : DR.HIND_U;
      this.frameAt(u, _p, _t, _n, _b);
      const r = radiusAt(u);
      // hip/shoulder socket on the lower flank
      const hip = _a.copy(_p).addScaledVector(_b, leg.side * r * 0.62).addScaledVector(_n, -r * 0.38);
      const foot = _c.copy(ls.foot);
      const lying = (this.lie || 0) > 0.5;
      if (lying) foot.set(hip.x + _b.x * leg.side * 1.7 - _t.x * 0.5, 0.0, hip.z + _b.z * leg.side * 1.7 - _t.z * 0.5);
      // generated feet stand on a wrist stump: the lower leg ends at its top, the sole stays on the contact point
      const ankleH = leg.foot.userData.ankle || 0; const sole = _q.copy(lying ? foot : ls.foot);
      if (ankleH > 0) { if (ls.planted > 0.5) foot.y += ankleH; else { _e.copy(hip).sub(foot); const hl = _e.length(); if (hl > 1e-3) foot.addScaledVector(_e, Math.min(ankleH, hl * 0.4) / hl); } }
      // two-bone IK: hip -> knee -> ankle
      const A = leg.upLen, Bn = leg.loLen;
      const toF = _d.copy(foot).sub(hip); let d = toF.length();
      const maxD = (A + Bn) * 0.985; if (d > maxD) { toF.multiplyScalar(maxD / d); d = maxD; foot.copy(hip).add(toF); }
      if (d < 0.3) d = 0.3;
      const dir = _e.copy(toF).normalize();
      const x = (A * A - Bn * Bn + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, A * A - x * x));
      // knee pole: forelegs bend backward (elbow), hind legs forward (knee), both splay outward
      const pole = new THREE.Vector3().copy(_t).multiplyScalar(leg.fore ? -0.8 : 0.9).addScaledVector(_b, leg.side * 0.75).addScaledVector(_n, 0.25);
      if (lying) pole.copy(_b).multiplyScalar(leg.side).addScaledVector(_t, leg.fore ? -0.4 : 0.4);
      pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const knee = new THREE.Vector3().copy(hip).addScaledVector(dir, x).addScaledVector(pole, h);
      leg.up.position.copy(hip); leg.up.quaternion.setFromUnitVectors(WORLD_UP, _d.copy(knee).sub(hip).normalize());
      leg.lo.position.copy(knee); leg.lo.quaternion.setFromUnitVectors(WORLD_UP, _d.copy(foot).sub(knee).normalize());
      // foot: toes forward along the body direction, flattened to the ground when planted, hanging when airborne
      const planted = ls.planted;
      if (ankleH > 0) { if (planted > 0.5) leg.foot.position.copy(sole); else { _e.copy(knee).sub(foot).normalize(); leg.foot.position.copy(foot).addScaledVector(_e, -ankleH); } }
      else leg.foot.position.copy(foot);
      const fwd = _d.copy(_t); if (planted > 0.5) { fwd.y = 0; } fwd.normalize();
      const upv = planted > 0.5 ? WORLD_UP : _e.copy(knee).sub(foot).normalize();
      const zAxis = fwd.clone().addScaledVector(upv, -fwd.dot(upv)).normalize();
      const xAxis = new THREE.Vector3().crossVectors(upv, zAxis).normalize();
      _m.makeBasis(xAxis, upv.clone ? upv.clone() : upv, zAxis);
      leg.foot.quaternion.setFromRotationMatrix(_m);
      const grip = ls.grip || 0;       // 0 = open/planted, 1 = clenched
      for (const t of leg.foot.userData.toes) { t.k.rotation.x = grip * 0.9 + (planted > 0.5 ? 0 : 0.35); t.toe.rotation.x = planted > 0.5 ? 0 : 0.3 - grip * 0.2; }
    }
  }

  _updateRibbons(dt, camera) {
    this.manePresentation?.begin();
    const st = this.state, tm = this.time;
    const vel = st.vel || _q.set(0, 0, 0);
    this.velSmooth.lerp(vel, 1 - Math.exp(-3 * dt));
    const drag = _e.copy(this.velSmooth).multiplyScalar(-0.085);      // ribbons trail behind the motion
    const dl = drag.length(); if (dl > 0.8) drag.multiplyScalar(0.8 / dl);
    const wind = _d.set(-0.55, 0.0, 0.1);
    // neck veils
    for (let i = 0; i < this.veils.length; i++) {
      const f = this.veils[i];
      this.frameAt(f.u, _p, _t, _n, _b);
      const r = radiusAt(f.u);
      const ca = Math.cos(f.ang), sa = Math.sin(f.ang);
      const out = _a.copy(_n).multiplyScalar(ca).addScaledVector(_b, sa);            // radial direction
      const side = _c.crossVectors(_t, out).normalize();
      let cx = _p.x + out.x * r * 0.9, cy = _p.y + out.y * r * 0.9, cz = _p.z + out.z * r * 0.9;
      if (this.manePresentation) { this.manePresentation.anchor(i, _p, _t, out, side); cx = _p.x; cy = _p.y; cz = _p.z; }
      // direction: outward and back along the body, then bending with drag, wind and gravity
      let dx = out.x * 0.30 - _t.x * 0.95, dy = out.y * 0.30 - _t.y * 0.95, dz = out.z * 0.30 - _t.z * 0.95;         // every strand leaves back along the neck
      const S = this.veilSet.seg, segL = f.len / S;
      let sim = f.sim;
      if (!sim) { sim = f.sim = { p: new Float32Array((S + 1) * 3), o: new Float32Array((S + 1) * 3) };
        for (let q = 0; q <= S; q++) { sim.p[q * 3] = cx - _t.x * segL * q; sim.p[q * 3 + 1] = Math.max(0.06, cy - 0.15 * q); sim.p[q * 3 + 2] = cz - _t.z * segL * q; } if (this.manePresentation) for (let q = 1; q <= S; q++) this.manePresentation.constrain(q, sim.p, segL, out, _t); sim.o.set(sim.p); }
      const P = sim.p, O = sim.o; P[0] = cx; P[1] = cy; P[2] = cz;
      // Zero-time refresh builds geometry/anchors without integrating retained Verlet velocity.
      if (dt > 0) {
        const h2 = Math.min(dt, 0.034) * Math.min(dt, 0.034) * 6;
        for (let q = 1; q <= S; q++) { const k = q * 3, y = q / S, stiff = (1 - y) * (1 - y);
          if (this.manePresentation) { this.manePresentation.integrate(i, q, P, O, h2, tm, drag, out, _t); continue; }
          const vx = (P[k] - O[k]) * 0.93, vy = (P[k + 1] - O[k + 1]) * 0.93, vz = (P[k + 2] - O[k + 2]) * 0.93; O[k] = P[k]; O[k + 1] = P[k + 1]; O[k + 2] = P[k + 2];
          const gust = Math.sin(tm * 1.6 * f.sp + f.ph + y * 3.2);
          P[k] += vx + (-0.8 + 0.6 * gust + (out.x * 1.6 - _t.x * 2.6) * stiff) * h2; P[k + 1] += vy + (-2.4 + (f.rise ? 4.6 * (1 - y) : 0) + out.y * 1.6 * stiff) * h2; P[k + 2] += vz + (0.3 * gust + (out.z * 1.6 - _t.z * 2.6) * stiff) * h2; }
        for (let it = 0; it < 3; it++) for (let q = 1; q <= S; q++) { if (this.manePresentation) { this.manePresentation.constrain(q, P, segL, out, _t); continue; } const k = q * 3, j = k - 3; const ex = P[k] - P[j], ey = P[k + 1] - P[j + 1], ez = P[k + 2] - P[j + 2]; const d = Math.hypot(ex, ey, ez) || 1e-5, g = segL / d; P[k] = P[j] + ex * g; P[k + 1] = Math.max(0.06, P[j + 1] + ey * g); P[k + 2] = P[j + 2] + ez * g; }
      }
      if (this.manePresentation) this.manePresentation.writeLock(i, P, out, side);
      else for (let q = 0; q <= S; q++) { const k = q * 3, y = q / S; const hw = f.w * Math.sin(Math.PI * Math.pow(Math.min(1, y * 0.9 + 0.1), 0.6)) * (1 - 0.35 * y) + 0.004;
        this.veilSet.row(i, q, P[k], P[k + 1], P[k + 2], side.x * hw, side.y * hw, side.z * hw); }
    }
    if (this.manePresentation) this.manePresentation.commit(); else this.veilSet.commit();
    // dorsal fins
    for (let i = 0; i < this.fins.length; i++) {
      const f = this.fins[i];
      this.frameAt(f.u, _p, _t, _n, _b);
      const r = radiusAt(f.u);
      const out = _a.copy(_n).multiplyScalar(Math.cos(f.ang)).addScaledVector(_b, Math.sin(f.ang));
      let cx = _p.x + out.x * r * 0.96, cy = _p.y + out.y * r * 0.96, cz = _p.z + out.z * r * 0.96;
      let dx = out.x * 0.8 - _t.x * 0.6, dy = out.y * 0.8 - _t.y * 0.6, dz = out.z * 0.8 - _t.z * 0.6;
      const segL = f.len / this.finSet.seg;
      for (let s = 0; s <= this.finSet.seg; s++) {
        const y = s / this.finSet.seg;
        const wv = Math.sin(tm * 2.6 * f.sp + f.ph + y * 4.0) * 0.10 * y;
        const hw = f.w * Math.sin(Math.PI * Math.pow(Math.min(1, y * 0.94 + 0.06), 0.75)) + 0.012;
        // fin lies in the plane of the spine (width along the tangent)
        this.finSet.row(i, s, cx + _b.x * wv, cy + _b.y * wv, cz + _b.z * wv, _t.x * hw, _t.y * hw, _t.z * hw);
        const cv = f.curve || 0.16; dx += drag.x * 0.2 - _t.x * cv; dy += drag.y * 0.2 - 0.02 - _t.y * cv; dz += drag.z * 0.2 - _t.z * cv;
        const l = 1 / Math.hypot(dx, dy, dz); cx += dx * l * segL; cy += dy * l * segL; cz += dz * l * segL;
        if (cy < 0.04) cy = 0.04;
      }
    }
    this.finSet.commit();
    // Decorative source-informed curved tines; actual tail frames remain shared.
    this.tailSet.update(this, tm, drag);
    this.faceCamera(camera);
  }

  // Pure camera-facing whisker geometry; no clock, spine, damping or Verlet state is advanced here.
  faceCamera(camera) {
    const st = this.state;
    // whiskers
    if (st.whisk) {
      const camPos = camera ? camera.position : _q.set(0, 5, 10);
      for (let w = 0; w < 2; w++) {
        const W0 = st.whisk[w];
        const sm = this._wsm || (this._wsm = [new Float32Array(48), new Float32Array(48)]); const q = sm[w]; q.set(W0.p.subarray(0, 48));
        for (let it = 0; it < 3; it++) for (let i = 1; i < W0.n - 1; i++) for (let c2 = 0; c2 < 3; c2++) q[i * 3 + c2] = 0.25 * q[(i - 1) * 3 + c2] + 0.5 * q[i * 3 + c2] + 0.25 * q[(i + 1) * 3 + c2];
        if (this.head3) {
          // Reattach only rendered root to this asset's measured lip; fixed-step16-node simulation stays intact.
          this.headInner.updateWorldMatrix(true, false);
          const offset = this._head3WhiskOffset || (this._head3WhiskOffset = new THREE.Vector3());
          offset.copy(this._head3WhiskRoots[w]).applyMatrix4(this.headInner.matrixWorld).sub(_p.fromArray(q));
          for (let k = 0; k < W0.n; k++) { const weight = Math.pow(1 - k / (W0.n - 1), 2);
            q[k * 3] += offset.x * weight; q[k * 3 + 1] += offset.y * weight; q[k * 3 + 2] += offset.z * weight; }
        }
        const cache = this._whiskCurves || (this._whiskCurves = [null, null]);
        let curve = cache[w];
        if (!curve || curve.points.length !== W0.n) curve = cache[w] = new THREE.CatmullRomCurve3(Array.from({ length: W0.n }, () => new THREE.Vector3()), false, 'centripetal');
        for (let k = 0; k < W0.n; k++) curve.points[k].fromArray(q, k * 3);
        const seg = this.whiskSet.seg;
        for (let s = 0; s <= seg; s++) {
          const u = s / seg, du = 0.25 / seg;
          curve.getPoint(u, _p); curve.getPoint(Math.max(0, u - du), _t); curve.getPoint(Math.min(1, u + du), _a);
          _t.subVectors(_a, _t).normalize();
          _a.copy(camPos).sub(_p).normalize(); _b.crossVectors(_t, _a).normalize();
          const hw = 0.0175 * Math.pow(1 - u, 0.85) + 0.0015;
          this.whiskSet.row(w, s, _p.x, _p.y, _p.z, _b.x * hw, _b.y * hw, _b.z * hw);
        }
      }
      this.whiskSet.commit();
    }
  }
}
