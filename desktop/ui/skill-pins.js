import {readConfig} from './source-config.js'
export async function matchesDigest(sources,digest){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sources)))
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')===digest
}

// Reviewed blob IDs in SKILL.md, runtime.json, run.js order. No remote code embedded.
export const careerRelease='8a846777eb13e68b31bf1ab914da225b36a6ec0a'
export const pins=Object.freeze({
  "agent-evaluation": {"revision":"c1b45a0b58d0072ea11199d96dcaf5d5251da1ad","blobs":["b18125e529771c4ec50227385c7252b142cd6b1a","1dfd28f751c6fe83a29ca2e192c0c95afe599bf5","89c5c1d523a4b58dce4a4c538654caa3986ce3ae"],"digest":"15da9abed23552cfc1dd8adac7644f430320a6f997eb518468d4a6dda58c55b0"},
  "agent-workflow": {"revision":"c1b45a0b58d0072ea11199d96dcaf5d5251da1ad","blobs":["4c58abaf0160bd63c9d06fe8e761eeb828edea96","489a69dbd0d1245d2f3b161c10be1d4b3a322cb7","78a808dd5ab2b3457bf4f0cc5f07683a8d8c5936"],"digest":"b97c5597ea28f8a139b381a21eac9afbde9d985f2a56308298ffa1ebf4abfc44"},
  "agent-regression": {"revision":"c1b45a0b58d0072ea11199d96dcaf5d5251da1ad","blobs":["6e09b8f2e0c96439895059b6b441a40dd9104734","d55296aa9cc253103cceb7feccecda50b7bf647d","e5b597d7b0ee9f0935dce041ce0ff626b87fc34c"],"digest":"0e4fbd8c0489216b99fcf4a88cbac8d61abc5cead4666c3bf7e012c3fac20480"},
  "gmail-draft": {"revision":"4596114dc6d4655e0cac7f84461723f9b14e8697","blobs":["92426947389dcb5edd16397e29979c6fba857ab0","d8a3bb65cc60069bf7d52dfe9308d8e799f4866f","174ae02761e5a017bd315cdeffea69191c333dbc"],"digest":"7aa90fa1f8283c5b2a8c4f30fd4f9d40c596e2ab7db3fc827cdba2ad3eadf52d"},
  "google-chat-draft": {"revision":"4596114dc6d4655e0cac7f84461723f9b14e8697","blobs":["4a7ecd04d082ddab4f3d339780bde198e8279d17","7157a64da117d03e494305ba84f9f49fa889105c","62f990455a0e0ffef52e6316ea82ae54d8b51e6f"],"digest":"eeff05509e04b783b5c74cbecff86d26fdfd3af8c2379aaefb4cfbc02e1eaedd"},
  "document-fields": {"revision": "26089ccf447f2677475c96bcb594e939eafbb568", "blobs": ["937cf7e452899f382c9bb707750005159ca34237", "71a5ac84e4757a2a1011f7939be2689eb01496ee", "57257a540c9d07206bfd3fd078d31efd22b3f7ce"], "digest": "ec8bc49465c7b2acdf347126504aa7a5ecc513404a6607bb69235e00364d750b"},
  "document-draft": {"revision": "26089ccf447f2677475c96bcb594e939eafbb568", "blobs": ["f0c38ac8d544705603c2c58ddcd39a92f219b538", "3fd642ccfcefab75dec78f2dafac600b83b44ae6", "d8b522927c036951c84df8d9e94669daae52add7"], "digest": "9a6a8439262d846e0f84840eaca5a5e4b4fdd8a29317ffb4f7dcc65cb55a9c82"},
  "test-plan-designer": {
    "revision": "3830a37078aec79d6a8963b76445af075759dc91",
    "blobs": [
      "eb7908813e6e743bcbfc13e151684b1304975fa9",
      "c7f7df9269bbd1697e9e287c085bc4c86d4d4870",
      "aea65f61cd72add4c77ecbf826d50e40b9721f4a"
    ],
    "digest": "01c5f66a9b251177b3014a5213f1373656d63b11917df47f3e1d898b383c8026"
  },
  "gherkin-to-appium": {
    "revision": "28ded5cade0b9220aabd11ce7af2aff9e4d3f62d",
    "blobs": [
      "a344e477f0a8b5cca1d9e3cb8e3aa22d8b188f81",
      "63516cea209ad0d04adc3bc3e58f958302888da1",
      "1cae814097eb651d342a0c92fc8a163e0be5e3b5"
    ],
    "digest": "b78d181affe3cf853bc2063c425dcabdcab71dfabf6b43b63f77e22c8fdc14ad"
  },
  "gherkin-to-playwright": {
    "revision": "28ded5cade0b9220aabd11ce7af2aff9e4d3f62d",
    "blobs": [
      "fe532e900880b51c54f6aad7b3a9a3d23424e18e",
      "64c2153d8b80bfc30d1696ba612c9fbc3e13f79a",
      "72a97742469dbe1a3e6b228c2b119d400fa845b0"
    ],
    "digest": "fbf393bd700298cec395d1ef5f41d4dec7d45ef612d4da1162391cc994638e30"
  },
  "flaky-test-analyzer": {
    "revision": "3830a37078aec79d6a8963b76445af075759dc91",
    "blobs": [
      "c0fed157f95077d8245a2c7f1d1d70a92d6a5c6f",
      "d14699c524d659e287515af0d655dab90caab47c",
      "214c9a404b60b0614e3df0736a25990b36702d85"
    ],
    "digest": "7faec4f3f759853b9c2658a852a61260c867f5bf04829ce959e1e2303bb3c402"
  },
  "allure-report-analyzer": {
    "revision": "3830a37078aec79d6a8963b76445af075759dc91",
    "blobs": [
      "bc8255b94ff7c461e01e081583c59e32f45891dc",
      "237c6ca1c9e8be90c79f683cf457b5871aa992ce",
      "e60eea2ba25de363962cd3006d5eda0735c47fc3"
    ],
    "digest": "83a9ee3584cbdeb5f5aad947269e6eb5c8d7823d51259df60e32aed8437ec730"
  },
  "regression-suite-designer": {
    "revision": "3830a37078aec79d6a8963b76445af075759dc91",
    "blobs": [
      "641603bc88ccd6df695f4ebb81e1f5fba324c51b",
      "84a91a7fff2d8dbcfe8e2070a4ca026e16e6d2db",
      "2fa92009b3809168e7534de1444ae262130773d0"
    ],
    "digest": "a8ffd8fe2be985095cc4c327764e229813b38c74725cf7a45b57e8987f379d9f"
  },
  "bug-report-generator": {
    "revision": "3830a37078aec79d6a8963b76445af075759dc91",
    "blobs": [
      "f9a1ec18b7c5a0f11fa1a02c0a61b44dbf875ab8",
      "3edc9c30406bfbebd24f02ab29aee1d3b0fa19eb",
      "6c4973f9352f3399748e8d1dab3ad4bf05e0ca69"
    ],
    "digest": "e829139b23d18af430f24f5fc326dbdaf9765731cfc930fdb773be22c4c8d414"
  },
  "audit-log-review": {
    "revision": "1075bbe5eedfb7bd09e1c11548232b568bfa3982",
    "blobs": [
      "dd2f09f287ccd0948cfd0979793b13d1c23b4a50",
      "60068a71db925e9fa9ad1fb20d1ea43a9df2f3bf",
      "edec3701c3366632a61e826e2e8a0893c4ea4d7d"
    ],
    "digest": "19c28e60fa07a0ea22170a7b5c389689b12c61fa2da345b7210c8990419040a9"
  },
  "device-baseline": {
    "revision": "1075bbe5eedfb7bd09e1c11548232b568bfa3982",
    "blobs": [
      "1d1b1b481a2f298dc601f6409adc9640f865e646",
      "0c7aaae7cd3a4f51b4db7d00cd139b18b233f821",
      "440f119773521d3d3de13198ca05b7d2bf281504"
    ],
    "digest": "790a2080cc5c52fb4a3bb18f7d245d23fc8e5eef45686e1d13705b1ee513c603"
  },
  "agent-permission-reviewer": {
    "revision": "3830a37078aec79d6a8963b76445af075759dc91",
    "blobs": [
      "36f6e8829ebfd88cada26fbdc890e4ed8c10586c",
      "f03b4d7cafe76e5248c983d98d0015f6fbafb015",
      "72adc71ccc58622068aa3fba228cd23b80f789c8"
    ],
    "digest": "e1385d9d0a09373b50fdf858c7ca7cdf3af754082c1e2500c7fd81fc457e90c8"
  },
  "dependency-report-reviewer": {
    "revision": "3830a37078aec79d6a8963b76445af075759dc91",
    "blobs": [
      "7054f2c708c4f1aa864d412929abf37a7fe8556b",
      "9e512084d28bfbdd923442c59236200da68e3028",
      "01501d2c32863b8799ec8b598c5467192fdb20db"
    ],
    "digest": "07a589efe2468fb02b61fdf1cf61943fc4fb037ddf009fa4e296dafb9ecf62bc"
  },
  "security-checklist-reviewer": {
    "revision": "3830a37078aec79d6a8963b76445af075759dc91",
    "blobs": [
      "3fcd271f6ffe4ff43ef3b72a2c25a7abd68d1245",
      "60f4f0eb14bbb9ce720401dd131ca4f95371570e",
      "9a4730daee9c6100a6bfd51e72f051a66b87674a"
    ],
    "digest": "eaf31ad25b47e7ab2c2cd33a93242d5c3d2e6afc2c4a070f0a2b89538c0a1792"
  },
  "threat-intelligence": {
    "revision": "1075bbe5eedfb7bd09e1c11548232b568bfa3982",
    "blobs": [
      "fe898bd555b3786a5c76e339d0ed9fe1aa8078aa",
      "0887aa9db732ea78189d0712dcdb153d10023584",
      "cb7008991fe71a51ebd82c8ce464920f9d2f9327"
    ],
    "digest": "2ce2ef83413577515b4ff6c02069124eb604155744405410341a941936f23a8f"
  },
  "security-event-monitor": {
    "revision": "1075bbe5eedfb7bd09e1c11548232b568bfa3982",
    "blobs": [
      "5717ca7606d478e64d335c1b10fcf8abdbd3b237",
      "3b14cc1da99bcb9adb252a80cecb591862aa6269",
      "7132fa8554445bfafac52dd4f1f8b1f4a3090304"
    ],
    "digest": "590c17b45e3235a0c1fbe97fd589680b47ccebee17db36c1c44f9d4cbb121b1e"
  },
  "incident-response": {
    "revision": "1075bbe5eedfb7bd09e1c11548232b568bfa3982",
    "blobs": [
      "4516a0c3d90bf4b05f776b29fb9474d0bcc41e64",
      "11a4a43e565bf74689fef47e8f69ba2f32b1e721",
      "7dc176a11c8badb374eb2fc871e96ce0ade3d99f"
    ],
    "digest": "a5e6d1858c7aeec2310b4f1f80f6d1961ffa8e5ef921c03d5e9239b84dbdd8f6"
  },
  "market-brief": {
    "revision": "84a21b7a6b7a698c07974481dee086afe5833813",
    "blobs": [
      "54fcbc8b969def4a1dae32ed8ce6841e2dba6030",
      "fda1d22c5883e1c4657db5e95325bdb263a0901b",
      "ee0efa8af31e48ce52f683917247f7a9d230a814"
    ],
    "digest": "a4b8290d10b9099660627809c9d061ec8e196dbd46a8fcadc321bb871336c79c"
  },
  "ai-news-collector": {
    "revision": "84a21b7a6b7a698c07974481dee086afe5833813",
    "blobs": [
      "dea1565b72d759c6d24bde8ce254fab3335adc0d",
      "72419a5f6d8ae6276866d3f8128f1e046493f6b8",
      "809a5726821cb5fed690b10496facdc4b71b61b4"
    ],
    "digest": "f40320a31d6933c431834ae9f02401dd6ef1b23a89c9df9cb5563c14ebc56b42"
  },
  "research-monitor": {
    "revision": "84a21b7a6b7a698c07974481dee086afe5833813",
    "blobs": [
      "bde5407ce0ab6f75c262f6075a5d3ebbdcb93e15",
      "7c6d8dc2c9907f86164b39610cfd3dcfce15440f",
      "33b7fb9e70c1b214d35aeaa1b4d2d30a6a56b87d"
    ],
    "digest": "ad727949f3da54ded33302596525ef1dde474a59ea14be593c6e10fc9f3d79ee"
  },
  "market-monitor": {
    "revision": "84a21b7a6b7a698c07974481dee086afe5833813",
    "blobs": [
      "e79564faf7b4f5f11b52e0d11d228ca21dd909c7",
      "587ef15cbeb36e1f8ad54b0da1009d87075810b7",
      "79128d61c7e3b3b9488ad467f225cb087f58b039"
    ],
    "digest": "7ee241bc59ab55de71478d0d658eeb9fa47baec48710b7684c72f8ca0a7c862f"
  },
  "signal-filter": {
    "revision": "84a21b7a6b7a698c07974481dee086afe5833813",
    "blobs": [
      "e325878c60e8279f0992969331ffa4911b34585a",
      "03f6c5336b459863325f12151057c6e9515bc863",
      "df69a463a750506fe8c44ddcb3dccb3580090132"
    ],
    "digest": "81817df54d166d80494990dd99260de7d981c05351aa29639bab7a92234d8498"
  },
  "horizon-impact": {
    "revision": "84a21b7a6b7a698c07974481dee086afe5833813",
    "blobs": [
      "0f5e83d46b7c7eeb471371ee9bdd36521194b3c9",
      "42dcada0f8cf6bb5e80a4173dde8c234fa10730f",
      "02cde794f29bd271d89eceead6e8b9c5a453bdb3"
    ],
    "digest": "05df173a31d7c271e52afb952e617d4f69d4a7fd404b7676132eb78dc5f366a5"
  },
  "qa-job-monitor": {
    "revision": careerRelease,
    "blobs": [
      "3bca149e8f80941cc781341697f1556776ddffd0",
      "e5aec5ebf9d84f65164f0f79d33ca93ec5ac1b70",
      "a00fdabacac2e3c872dc8f208a1159925b9cdf2b"
    ],
    "digest": "00538c1b31d8d0d5d2994715706a63d48146d3653113c4cd6da2286c570459ae"
  },
  "skill-gap-review": {
    "revision": careerRelease,
    "blobs": [
      "ff91448b67f96b3c08c96a82360414d2db9c973e",
      "06d7951c158034efd55b8bbafc393e96b3567833",
      "dc28e665a7830e2544a45a4cb7ab90a4f9143b3d"
    ],
    "digest": "0ba7f40f0520256139c4d8ac5319f4ccb85cd65c7c387a47df55b284f091f06a"
  },
  "qa-job-fetcher": {
    "revision": careerRelease,
    "blobs": [
      "49d2ecbf0715b764e96212706f30bd08561dab4f",
      "c0f7a1eee4c73ba412a1a014d3be351980578d9b",
      "6f09285b091615bd2f8a4221f198032a03020ce2"
    ],
    "digest": "e547a34b588398eb753194f9f0794d9bd2400ea34b364ab06b8f8ea47ef608ae"
  },
  "cv-job-match": {
    "revision": careerRelease,
    "blobs": [
      "f54ed186f2a9bf430fcfd90f73d4683d02d850bd",
      "5d466816f76eb4820e0e9e4d37216b9a8e576116",
      "7a416336df569b862716cf8541cf0504deefca68"
    ],
    "digest": "e87305680ae0ff2a6f2baa81f36fa4b65d46c7fc1c1f2fb1018eecca4f8da6e1"
  },
  "qa-it-report": {"revision": careerRelease,"blobs":["d8ceb4095c43f7b6aac85ae38b4e5c1d02a9c30e","5abf9ab9496d5a8e2c7101bc4e459fd0f516dddc","7340fc4e3d64621c24b8f05e508164a8a7631e9d"],"digest":"cde70f265bc7a852e98c834946d1994d24c483653a057bf28adac092919fe95e"},
  "qa-market-trends": {
    "revision": careerRelease,
    "blobs": [
      "e4abfa47e1986786ad4a074f2c2581e12d2e73b8",
      "27d0487a5e605531f6f09fa066b6736009ab33eb",
      "a8ff43b56c82b9ef1b1038375ba7aedb32c76dbf"
    ],
    "digest": "31477f51730db9337e8f35a3b483faffbde64222b655a992effe23b64ae04eb1"
  },
  "project-review": {
    "revision": "d04c406721bc19c990b63613876a7125abac8fa9",
    "blobs": [
      "92736174262f6423befbbd9470ed973aa7c5f05b",
      "b82f82812b25a350522670d1c90488a586b2dd85",
      "860a8b441f64e11a7154186870a502d453b8f765"
    ],
    "digest": "76d213d447e1b504adafe1c7f114d574daa5cc9583a7009b9c3431ecc894f54a"
  },
  "change-proposal": {
    "revision": "d04c406721bc19c990b63613876a7125abac8fa9",
    "blobs": [
      "6f2c31b83d332234779d214d1d0045be2cef41ec",
      "efc53354f739a1c2ada8159d504dbf8ec3a4aaf3",
      "64c03adfc32473a9537ca7d1947a523b6b922ce1"
    ],
    "digest": "b7df9ee2472317257bb41cc717d16a41ddc081e18b94cec2013387d2815ad983"
  },
  "skill-gap-detector": {
    "revision": "3830a37078aec79d6a8963b76445af075759dc91",
    "blobs": [
      "aca2168ffdc190d6d3442ed94328851ad4e90a6b",
      "cc8a9405c877f10c08662855f585cb94db58fb3e",
      "e80d01f142d3ec35eb239df3857183e5684dc39a"
    ],
    "digest": "c134abd2009993fba41be4aeb8ea446e768bf5f2c6b7a344d121640fca93962f"
  },
  "skill-duplicate-detector": {
    "revision": "3830a37078aec79d6a8963b76445af075759dc91",
    "blobs": [
      "159eceda313598f0d788ab03e63411e2c72b1720",
      "6228722c13075accea027ce04f8bb8ca9715c514",
      "191f48d518f416100ca8a4b9788b2c2310c73be6"
    ],
    "digest": "10239c6da7ca447a9104bb0bedaa37963ac77ac1af10735d1e2ae3834eb0dabd"
  },
  "permission-review": {
    "revision": "16f0dfc45ecf18c80a90edb7691affdb90cd8e98",
    "blobs": [
      "ab3a3c39642d7091840e6b5b9c9cfa6c28218dcc",
      "8dfa281f3774855528fe7558a41bda514f7d868e",
      "2d78d23c194d0923ef675e542df8777dbe70e137"
    ],
    "digest": "39d6380482f46423f533e7b4f4d717967189eda5425ed7ed2b0515dd12371c1a"
  },
  "footprint-review": {
    "revision": "16f0dfc45ecf18c80a90edb7691affdb90cd8e98",
    "blobs": [
      "e78962106a01c20a99104640762521198ed659ae",
      "d108602edca1eda4bc28716e934725e609a3d08a",
      "c5f9487eecbdd50b7ac8802e1b07a0b6907f33b3"
    ],
    "digest": "03b49d8f24ce5c92944a638d3707735632a930b0e635c1b95c0c18bbfa94e68a"
  },
  "public-footprint-monitor": {
    "revision": "16f0dfc45ecf18c80a90edb7691affdb90cd8e98",
    "blobs": [
      "c065ac14a1caa73c39716e239746add9021de666",
      "0866fc4e5ca2573935ccf62bb44113ca7469fa3d",
      "44b4837f75c90bd206bab8cd96712dd4c322a668"
    ],
    "digest": "7868c9c5726cc8ec102b0d6c6ac89f8492b3615931f71c08cd788751f595b01d"
  },
  "breach-monitor": {
    "revision": "16f0dfc45ecf18c80a90edb7691affdb90cd8e98",
    "blobs": [
      "24da54fd40a67ba5f2af2566a3fcc6f573491d19",
      "c8e40a967999137c38b2b3641b08dc914fe2f223",
      "cc31983f69c35a165056413bbc6e2aedbd0d0e57"
    ],
    "digest": "a962e2b8f10fe2f30e79df64d7db67547a7b336db15b0a23772661a00b9f6066"
  },
  "privacy-report": {
    "revision": "16f0dfc45ecf18c80a90edb7691affdb90cd8e98",
    "blobs": [
      "abf797eec7cfeea6fddc9880b1b61e13f2b5646e",
      "37331a625db8c21f94583da18d48f8e12b19b868",
      "293836b12e4ceb55c119e03341791434f1511ced"
    ],
    "digest": "2115796231d308fc1873fbda97587769c35c67b33720823d114224854b1d4906"
  },
  "footprint-cleanup": {
    "revision": "16f0dfc45ecf18c80a90edb7691affdb90cd8e98",
    "blobs": [
      "312f5f18921fe1703d24b7db0b2d3755d3ac3b36",
      "677ac1407e44f3899a03aa22c7fe6622ed4855f9",
      "9ef77b5a509e3d2d50970725630363bf8fb9951b"
    ],
    "digest": "354b05ac3a37c35f9800a43cde962abd98e6ae9dfa57e44b53b2e3796a2c7363"
  },
  "energy-balance": {
    "revision": "e1c8a07b35d06df4dfabe4891c8d5bec85f8de05",
    "blobs": [
      "96436ac6b21c44c15df03adaf7da47a0ddc49b20",
      "96d20597a5299c2bd9e4e5ccab3c6072d89c37ab",
      "33cd2ce33919b2e1db708aca47d6dc9882be89e8"
    ],
    "digest": "09e91628a5e26a9c4140f8177d7088199bc740d979ea5dd3d639954bd2f774f5"
  },
  "seasonal-check": {
    "revision": "e1c8a07b35d06df4dfabe4891c8d5bec85f8de05",
    "blobs": [
      "f55eaf5958e1c3eb8e6db0f6552600fddb6f4d45",
      "e5069e648307835c442f16770a9953f94deceb41",
      "6e6c4437fd988b31347155df13db4e0233321d05"
    ],
    "digest": "c0054a982b77bd3e9acbda33273585e4e6e8092cd703048cd639b274f8cb26a6"
  },
  "offgrid-planner": {
    "revision": "e1c8a07b35d06df4dfabe4891c8d5bec85f8de05",
    "blobs": [
      "a247757b2c4b3766abf0c7e726369d4f93efcd19",
      "77775a4940869c6ec31eba23edc2a14935138e86",
      "588412420262d10c6d2bd9856bea1c3a4888f724"
    ],
    "digest": "4d6a5e7cd12ee5d8191642721e38691944da1c185486a8270e2e7e34eeb60377"
  },
  "cabin-trip-brief": {
    "revision": "e1c8a07b35d06df4dfabe4891c8d5bec85f8de05",
    "blobs": [
      "5a79e8b1710cc440d7112699b28adf85c7223a75",
      "03dd15bbab383db4a8f3ce7b03641a3a6b872e14",
      "9b20970f4391bea8706a89705c2b865c9a313523"
    ],
    "digest": "c164db13329ae3860fbf07006867b367ad1107b68df8e4befdbf637561d226c4"
  },
  "cabin-readings": {
    "revision": "e1c8a07b35d06df4dfabe4891c8d5bec85f8de05",
    "blobs": [
      "c7790468f77d3b6c452c6b5aa8109039b196f96f",
      "eb1b5a16109f9987bd3a4938ccafaad6c3141a6a",
      "d81596389b8eb1d6b99ae3f3f105976fd85e817a"
    ],
    "digest": "a06a12bd72fb20d333c069d3917dd4ec41e0e159734d6115165a42156315f9e2"
  },
  "activity-reminder": {
    "revision": "6e92ff05eefd25c4308a4f89d9468b4fa657e07e",
    "blobs": [
      "142f97f30ae905637e44ef80a3c5060cc3e2d39d",
      "4ed70dfea54c0b21415580f1bd31040314ce1abf",
      "cd4f516f02450daf16ea5ecf73961bc0ce2aa369"
    ],
    "digest": "4a7fe5a4e09c515d33eb282a248040f7713250579e30f18b24fc8515734d8b17"
  },
  "article-review": {
    "revision": "a79151c1c243bf86fdc7b1a38b13711ae970bc71",
    "blobs": [
      "2e29a702cfc86dd2e08c87e7f5d70b0dbaeaaacc",
      "f204f2ecfa1e11309c652ab518190949554835d9",
      "411c8bb305e2ddbb0379e8ba8bcf9b1e9b4c9bad"
    ],
    "digest": "c93f640175a937555f2da27da4617ab2dad451e0ae2e5b3989d2e9bdc02850ca"
  },
  "critical-briefing": {
    "revision": "a79151c1c243bf86fdc7b1a38b13711ae970bc71",
    "blobs": [
      "660c1d3b9f91c7524e9825a6eaa1792e33fa1f59",
      "c05b3a8c902682cdd4a79e835f63b5b7185dd71c",
      "65a8549d7807f124bf4e0b6c49386c9285c8e985"
    ],
    "digest": "b4f247b775797deb161a5321226c0c80db9b8d67de28382b8a9b295bb75862b0"
  }
})

export const careerSingle='bbe4bcf0ab57760d0259f5d79ca3c336e8610e2a'
export const careerRevisions=Object.freeze([careerRelease,careerSingle])
const singleReport=Object.freeze({revision:careerSingle,blobs:Object.freeze(["7ec61eb5599df501b0301bfa03c0331dd31c9ca1", "871d9506f3a09f0264e27e00891186cc1bfdb067", "a864f954672475e96cb70aafe5166ef49830bf01"]),digest:'4465acf0e5944beddd663e899e1c235dddf20c7f94493d1a3445f4a022e3643f'})
export function pinFor(name){
 const pin=pins[name]
 if(pin?.revision!==careerRelease)return pin
 const repo=readConfig().find(s=>s.kind!=='knowledge'&&s.name==='przemastro/asqo-career-skills')
 if(repo?.ref!==careerSingle)return pin
 return name==='qa-it-report'?singleReport:{...pin,revision:careerSingle}
}
