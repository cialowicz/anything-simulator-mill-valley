const fleet = [
  {
    "id": "maluch",
    "ref": "land/maluch.png",
    "cues": "Short boxy cabin, rear vents",
    "cost": {
      "body": [
        1666,
        1792
      ],
      "total": [
        3302,
        3428
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      88.55,
      94.1,
      88.55
    ],
    "error": 4.3,
    "count": 30
  },
  {
    "id": "compact",
    "ref": "compact-dodge-neon.png",
    "cues": "1996 Dodge Neon · arched cab-forward roof, short trunk, oval lamps",
    "cost": {
      "body": [
        1408,
        1790
      ],
      "total": [
        3044,
        3426
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      92.04,
      95.07,
      92.04
    ],
    "error": 4.14,
    "count": 34
  },
  {
    "id": "coupe",
    "ref": "coupe-honda-civic-si.png",
    "cues": "1999 Civic Si · two-door roof arc, quarter glass, small spoiler",
    "cost": {
      "body": [
        1336,
        1680
      ],
      "total": [
        2972,
        3316
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      91.64,
      94.12,
      91.64
    ],
    "error": 3.14,
    "count": 32
  },
  {
    "id": "hatchback",
    "ref": "hatchback-vw-golf-mk2-gti.png",
    "cues": "Mk2 Golf GTI · upright three-door hatch, sloped tail, four round lamps",
    "cost": {
      "body": [
        1318,
        1724
      ],
      "total": [
        2954,
        3360
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      90.92,
      96.03,
      90.92
    ],
    "error": 4.3,
    "count": 33
  },
  {
    "id": "minivan",
    "ref": "minivan-toyota-sienna.png",
    "cues": "2016 Sienna · sloping nose, long sliding-door glass, upright hatch",
    "cost": {
      "body": [
        1280,
        1698
      ],
      "total": [
        2916,
        3350
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      88.73,
      95.46,
      88.73
    ],
    "error": 3.83,
    "count": 30
  },
  {
    "id": "offroad",
    "ref": "offroad-land-rover-110.png",
    "cues": "1985 One Ten · upright five-door body, flat hood spare and vertical rear spare",
    "cost": {
      "body": [
        1630,
        1790
      ],
      "total": [
        3282,
        3442
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      89.59,
      95.76,
      89.59
    ],
    "error": 2.67,
    "count": 61
  },
  {
    "id": "pickup",
    "ref": "pickup-toyota-hilux.png",
    "cues": "Marty’s Hilux · lifted stance, extended cab, open bed, four lamps over cab and two on front bar",
    "cost": {
      "body": [
        1792,
        1788
      ],
      "total": [
        3444,
        3440
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      84.55,
      90.57,
      84.55
    ],
    "error": 3.23,
    "count": 65
  },
  {
    "id": "sedan",
    "ref": "sedan-bmw-f30.png",
    "cues": "BMW F30 · long hood, rear-set cabin, paired grille",
    "cost": {
      "body": [
        1344,
        1666
      ],
      "total": [
        2980,
        3318
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      93.11,
      93.17,
      93.11
    ],
    "error": 4.92,
    "count": 32
  },
  {
    "id": "police",
    "ref": "police-ford-crown-victoria.png",
    "cues": "Crown Victoria · long rear deck, push bar, roof lights",
    "cost": {
      "body": [
        1428,
        1774
      ],
      "total": [
        3088,
        3434
      ],
      "passes": [
        11,
        11
      ]
    },
    "overlaps": [
      90.82,
      92.65,
      90.82
    ],
    "error": 4.24,
    "count": 38
  },
  {
    "id": "sport",
    "ref": "sport-porsche-718-gt4.png",
    "cues": "718 Cayman GT4 · raised fenders, teardrop canopy, fixed wing",
    "cost": {
      "body": [
        1356,
        1706
      ],
      "total": [
        2992,
        3358
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      89.48,
      91.56,
      89.48
    ],
    "error": 3.87,
    "count": 38
  },
  {
    "id": "suv",
    "ref": "suv-ford-explorer.png",
    "cues": "2017 Explorer · high square nose, dark pillars, roof rails",
    "cost": {
      "body": [
        1332,
        1748
      ],
      "total": [
        2968,
        3384
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      88.93,
      95.42,
      88.93
    ],
    "error": 4.8,
    "count": 30
  },
  {
    "id": "wagon",
    "ref": "wagon-mercedes-s123.png",
    "cues": "W123 estate · upright grille, long level roof, tall rear glass",
    "cost": {
      "body": [
        1390,
        1694
      ],
      "total": [
        3026,
        3330
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      88.19,
      94.37,
      88.19
    ],
    "error": 4.98,
    "count": 29
  },
  {
    "id": "rs6",
    "ref": "rs6-audi-rs6-avant.png",
    "cues": "C8 Avant · low roof, flared shoulders, raked hatch",
    "cost": {
      "body": [
        1458,
        1788
      ],
      "total": [
        3094,
        3440
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      90.41,
      95.17,
      90.41
    ],
    "error": 3.52,
    "count": 31
  },
  {
    "id": "nightcar",
    "ref": "land/nightcar.png",
    "cues": "Long tapered nose, swept fins, central exhaust",
    "cost": {
      "body": [
        1380,
        1396
      ],
      "total": [
        3016,
        3032
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      85.88,
      86.68,
      85.88
    ],
    "error": 3.77,
    "count": 37
  },
  {
    "id": "webcar",
    "ref": "land/webcar.png",
    "cues": "Single open seat, high arches, chunky wheels, wing",
    "cost": {
      "body": [
        1266,
        1278
      ],
      "total": [
        2810,
        2822
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      89.88,
      85.34,
      89.88
    ],
    "error": 4.86,
    "count": 59
  },
  {
    "id": "bmx",
    "ref": "land/bmx.png",
    "cues": "Low frame, small wheels, raised crossbar",
    "cost": {
      "body": [
        328,
        588
      ],
      "total": [
        896,
        1284
      ],
      "passes": [
        3,
        3
      ]
    },
    "overlaps": [],
    "error": 2.43,
    "count": 9
  },
  {
    "id": "roadBike",
    "ref": "land/road-bike.png",
    "cues": "Thin tires, drop bars, high saddle",
    "cost": {
      "body": [
        368,
        732
      ],
      "total": [
        936,
        1428
      ],
      "passes": [
        3,
        3
      ]
    },
    "overlaps": [],
    "error": 1.61,
    "count": 9
  },
  {
    "id": "mountainBike",
    "ref": "land/mountain-bike.png",
    "cues": "Sloping top tube, wide bars, thick tires",
    "cost": {
      "body": [
        328,
        644
      ],
      "total": [
        896,
        1340
      ],
      "passes": [
        3,
        3
      ]
    },
    "overlaps": [],
    "error": 2.67,
    "count": 9
  },
  {
    "id": "scooter",
    "ref": "land/scooter.png",
    "cues": "Step-through floor, curved leg shield",
    "cost": {
      "body": [
        228,
        608
      ],
      "total": [
        920,
        1276
      ],
      "passes": [
        7,
        7
      ]
    },
    "overlaps": [],
    "error": 4.02,
    "count": 9
  },
  {
    "id": "dirtBike",
    "ref": "land/dirt-bike.png",
    "cues": "High mudguard, slim saddle, tall fork",
    "cost": {
      "body": [
        252,
        776
      ],
      "total": [
        1120,
        1484
      ],
      "passes": [
        7,
        7
      ]
    },
    "overlaps": [],
    "error": 3.37,
    "count": 9
  },
  {
    "id": "sportBike",
    "ref": "land/sport-bike.png",
    "cues": "Full fairing, low bars, raised tail",
    "cost": {
      "body": [
        252,
        844
      ],
      "total": [
        944,
        1512
      ],
      "passes": [
        7,
        7
      ]
    },
    "overlaps": [],
    "error": 4.57,
    "count": 9
  },
  {
    "id": "cruiser",
    "ref": "land/cruiser.png",
    "cues": "Low seat, swept bars, raked fork",
    "cost": {
      "body": [
        264,
        1028
      ],
      "total": [
        956,
        1696
      ],
      "passes": [
        7,
        7
      ]
    },
    "overlaps": [],
    "error": 4.69,
    "count": 9
  },
  {
    "id": "snowmobile",
    "ref": "winter/snowmobile.png",
    "cues": "Two front skis, long saddle, single rear track",
    "cost": {
      "body": [
        312,
        728
      ],
      "total": [
        1444,
        1076
      ],
      "passes": [
        9,
        5
      ]
    },
    "overlaps": [
      75.76,
      74.65,
      75.76
    ],
    "error": 8.77,
    "count": 85
  },
  {
    "id": "humvee",
    "ref": "land/humvee.png",
    "cues": "Wide square hood, low cab",
    "cost": {
      "body": [
        300,
        396
      ],
      "total": [
        1760,
        1856
      ],
      "passes": [
        11,
        11
      ]
    },
    "overlaps": [
      83.61,
      86.91,
      83.61
    ],
    "error": 5.95,
    "count": 40
  },
  {
    "id": "tank",
    "ref": "land/abrams.png",
    "cues": "Low tracked hull, angular turret outline",
    "cost": {
      "body": [
        684,
        880
      ],
      "total": [
        1484,
        1676
      ],
      "passes": [
        7,
        7
      ]
    },
    "overlaps": [
      84.14,
      84.64,
      84.14
    ],
    "error": 9.86,
    "count": 59
  },
  {
    "id": "fireEngine",
    "ref": "land/fire-engine.png",
    "cues": "Flat cab, roof ladder, side lockers",
    "cost": {
      "body": [
        576,
        808
      ],
      "total": [
        2044,
        2300
      ],
      "passes": [
        13,
        13
      ]
    },
    "overlaps": [
      84.56,
      86.95,
      84.56
    ],
    "error": 5.98,
    "count": 38
  },
  {
    "id": "plow",
    "ref": "winter/snowplow.png",
    "cues": "Angled yellow blade, high steel bed, rear spreader",
    "cost": {
      "body": [
        400,
        1304
      ],
      "total": [
        1748,
        2652
      ],
      "passes": [
        11,
        11
      ]
    },
    "overlaps": [
      87.28,
      71.65,
      87.28
    ],
    "error": 11.43,
    "count": 36
  },
  {
    "id": "bus",
    "ref": "land/city-bus.png",
    "cues": "Flat nose, continuous left windows, right doors",
    "cost": {
      "body": [
        396,
        548
      ],
      "total": [
        1696,
        1848
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      92.97,
      94.56,
      92.97
    ],
    "error": 5.36,
    "count": 41
  },
  {
    "id": "schoolBus",
    "ref": "land/school-bus.png",
    "cues": "Projecting hood, rub rails, left stop arm",
    "cost": {
      "body": [
        360,
        762
      ],
      "total": [
        1714,
        2116
      ],
      "passes": [
        11,
        11
      ]
    },
    "overlaps": [
      92.43,
      93.54,
      92.43
    ],
    "error": 4.45,
    "count": 35
  },
  {
    "id": "plane",
    "ref": "air/cessna-172.png",
    "cues": "Strut-braced high wing, tricycle gear",
    "cost": {
      "body": [
        778,
        730
      ],
      "total": [
        1524,
        1476
      ],
      "passes": [
        8,
        8
      ]
    },
    "overlaps": [
      94.03,
      98.94,
      94.03
    ],
    "error": 4.2,
    "count": 40
  },
  {
    "id": "cub",
    "ref": "air/super-cub.png",
    "cues": "Slim tandem cabin, paired floats",
    "cost": {
      "body": [
        1020,
        1036
      ],
      "total": [
        1178,
        1194
      ],
      "passes": [
        5,
        5
      ]
    },
    "overlaps": [
      93.48,
      98.65,
      93.48
    ],
    "error": 4.2,
    "count": 43
  },
  {
    "id": "beaver",
    "ref": "air/beaver.png",
    "cues": "Round radial cowling, broad cabin, paired floats",
    "cost": {
      "body": [
        1104,
        1104
      ],
      "total": [
        1286,
        1286
      ],
      "passes": [
        5,
        5
      ]
    },
    "overlaps": [
      94.54,
      99.2,
      94.54
    ],
    "error": 4.2,
    "count": 44
  },
  {
    "id": "cargo",
    "ref": "air/hercules.png",
    "cues": "High straight wing, four nacelles, tall fin, ramp",
    "cost": {
      "body": [
        782,
        786
      ],
      "total": [
        2054,
        2058
      ],
      "passes": [
        15,
        15
      ]
    },
    "overlaps": [
      90.66,
      99.4,
      90.66
    ],
    "error": 3.05,
    "count": 41
  },
  {
    "id": "spooky",
    "ref": "air/spooky.png",
    "cues": "Shared Hercules shape, dark finish and existing asymmetric details",
    "cost": {
      "body": [
        782,
        786
      ],
      "total": [
        2158,
        2162
      ],
      "passes": [
        17,
        17
      ]
    },
    "overlaps": [
      90.66,
      99.4,
      90.66
    ],
    "error": 3.05,
    "count": 41
  },
  {
    "id": "glider",
    "ref": "air/hang-glider.png",
    "cues": "Swept delta, kingpost, triangular control frame",
    "cost": {
      "body": [
        276,
        420
      ],
      "total": [
        276,
        420
      ],
      "passes": [
        1,
        1
      ]
    },
    "overlaps": [],
    "error": 0.38,
    "count": 7
  },
  {
    "id": "gyro",
    "ref": "air/gyrocopter.png",
    "cues": "Open tandem pod, pusher, mast, low tail boom",
    "cost": {
      "body": [
        428,
        546
      ],
      "total": [
        1126,
        1244
      ],
      "passes": [
        6,
        6
      ]
    },
    "overlaps": [
      67.83,
      52.53,
      67.83
    ],
    "error": 35.55,
    "count": 38
  },
  {
    "id": "sleigh",
    "ref": "winter/sleigh.png",
    "cues": "Raised back, curled runners, two-seat bench, sack and rim lights",
    "cost": {
      "body": [
        768,
        1012
      ],
      "total": [
        5520,
        7340
      ],
      "passes": [
        43,
        43
      ]
    },
    "overlaps": [
      74.74,
      72.31,
      74.74
    ],
    "error": 12.67,
    "count": 79
  },
  {
    "id": "md500",
    "ref": "air/md-500.png",
    "cues": "Egg canopy, slender boom, skids",
    "cost": {
      "body": [
        716,
        980
      ],
      "total": [
        1028,
        1292
      ],
      "passes": [
        6,
        6
      ]
    },
    "overlaps": [
      78.83,
      67.21,
      78.83
    ],
    "error": 30.86,
    "count": 44
  },
  {
    "id": "apache",
    "ref": "air/apache.png",
    "cues": "Stepped tandem canopy, cheek fairings, stub wings",
    "cost": {
      "body": [
        678,
        1390
      ],
      "total": [
        1014,
        1726
      ],
      "passes": [
        8,
        8
      ]
    },
    "overlaps": [
      64.58,
      51.36,
      64.58
    ],
    "error": 51.95,
    "count": 41
  },
  {
    "id": "f16",
    "ref": "air/falcon.png",
    "cues": "Bubble canopy, chin intake, swept wings, single fin",
    "cost": {
      "body": [
        998,
        1032
      ],
      "total": [
        1814,
        1848
      ],
      "passes": [
        10,
        10
      ]
    },
    "overlaps": [
      90.68,
      98.58,
      90.68
    ],
    "error": 3.05,
    "count": 45
  },
  {
    "id": "jet",
    "ref": "air/ts-11-iskra.png",
    "cues": "TS-11 Iskra (replaced the A-37B 2026-12-07) · long tandem canopy, pod-and-boom fuselage, root intakes, single nozzle under the boom, no tip tanks",
    "cost": {
      "body": [
        1132,
        1132
      ],
      "total": [
        1960,
        1960
      ],
      "passes": [
        10,
        10
      ]
    },
    "overlaps": [
      98.72,
      99.15,
      98.72
    ],
    "error": 0.86,
    "count": 57
  },
  {
    "id": "runabout",
    "ref": "water/bowrider.png",
    "cues": "Open bow, split windscreen, single outboard",
    "cost": {
      "body": [
        683,
        972
      ],
      "total": [
        719,
        1008
      ],
      "passes": [
        2,
        2
      ]
    },
    "overlaps": [
      96.58,
      97.58,
      96.58
    ],
    "error": 2.86,
    "count": 63
  },
  {
    "id": "seaPickle",
    "ref": "water/sea-pickle.png",
    "cues": "Shared bowrider hull, green finish, existing bow fixture",
    "cost": {
      "body": [
        683,
        976
      ],
      "total": [
        835,
        1128
      ],
      "passes": [
        4,
        4
      ]
    },
    "overlaps": [
      97.06,
      97.04,
      97.06
    ],
    "error": 2.86,
    "count": 59
  },
  {
    "id": "speedboat",
    "ref": "water/speedboat.png",
    "cues": "Long closed foredeck, aft cockpit, deep V",
    "cost": {
      "body": [
        1195,
        1258
      ],
      "total": [
        1231,
        1294
      ],
      "passes": [
        2,
        2
      ]
    },
    "overlaps": [
      97.99,
      97.51,
      97.98
    ],
    "error": 2.03,
    "count": 78
  },
  {
    "id": "jetski",
    "ref": "water/jet-ski.png",
    "cues": "Pointed cowl, narrow saddle, rear step",
    "cost": {
      "body": [
        320,
        400
      ],
      "total": [
        356,
        436
      ],
      "passes": [
        2,
        2
      ]
    },
    "overlaps": [
      95.54,
      98.11,
      95.53
    ],
    "error": 2.08,
    "count": 60
  },
  {
    "id": "sloop",
    "ref": "water/sailboat.png",
    "cues": "Single mast, two sails, fin keel",
    "cost": {
      "body": [
        516,
        644
      ],
      "total": [
        600,
        728
      ],
      "passes": [
        4,
        4
      ]
    },
    "overlaps": [
      88.83,
      96.35,
      88.83
    ],
    "error": 3.39,
    "count": 22
  },
  {
    "id": "yacht",
    "ref": "water/flybridge.png",
    "cues": "Stepped cabin, open upper helm, swim platform",
    "cost": {
      "body": [
        620,
        704
      ],
      "total": [
        668,
        752
      ],
      "passes": [
        2,
        2
      ]
    },
    "overlaps": [
      97.4,
      98.19,
      97.4
    ],
    "error": 2.45,
    "count": 52
  },
  {
    "id": "reindeer",
    "ref": "winter/reindeer.png",
    "cues": "Standing pose · articulated legs, pale rump, branching antlers and bell",
    "error": 3.09
  },
  {
    "id": "team",
    "ref": "winter/team.png",
    "cues": "Four pairs · full harness · 2 m between rows"
  }
];
