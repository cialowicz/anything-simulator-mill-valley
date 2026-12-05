const fleet = [
  {
    "id": "maluch",
    "ref": "land/maluch.png",
    "cues": "Short boxy cabin, rear vents",
    "cost": {
      "body": [
        1666,
        1666
      ],
      "total": [
        3302,
        3302
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      89.37,
      93.94,
      89.37
    ],
    "error": 4.02,
    "count": 30
  },
  {
    "id": "compact",
    "ref": "compact-dodge-neon.png",
    "cues": "1996 Dodge Neon · arched cab-forward roof, short trunk, oval lamps",
    "cost": {
      "body": [
        1408,
        1412
      ],
      "total": [
        3044,
        3048
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      91.27,
      92.07,
      91.27
    ],
    "error": 4.83,
    "count": 34
  },
  {
    "id": "coupe",
    "ref": "coupe-honda-civic-si.png",
    "cues": "1999 Civic Si · two-door roof arc, quarter glass, small spoiler",
    "cost": {
      "body": [
        1336,
        1392
      ],
      "total": [
        2972,
        3028
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      91.6,
      91.53,
      91.6
    ],
    "error": 4.48,
    "count": 32
  },
  {
    "id": "hatchback",
    "ref": "hatchback-vw-golf-mk2-gti.png",
    "cues": "Mk2 Golf GTI · upright three-door hatch, sloped tail, four round lamps",
    "cost": {
      "body": [
        1318,
        1410
      ],
      "total": [
        2954,
        3046
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      92.68,
      94.74,
      92.68
    ],
    "error": 2.52,
    "count": 29
  },
  {
    "id": "minivan",
    "ref": "minivan-toyota-sienna.png",
    "cues": "2016 Sienna · sloping nose, long sliding-door glass, upright hatch",
    "cost": {
      "body": [
        1280,
        1324
      ],
      "total": [
        2916,
        2976
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      91.95,
      92.72,
      91.95
    ],
    "error": 2.2,
    "count": 30
  },
  {
    "id": "offroad",
    "ref": "offroad-land-rover-110.png",
    "cues": "1985 One Ten · upright five-door body, flat hood spare and vertical rear spare",
    "cost": {
      "body": [
        1630,
        1666
      ],
      "total": [
        3282,
        3318
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      96.09,
      93.39,
      96.09
    ],
    "error": 4.09,
    "count": 39
  },
  {
    "id": "pickup",
    "ref": "pickup-toyota-hilux.png",
    "cues": "Marty’s Hilux · lifted stance, extended cab, open bed, four lamps over cab and two on front bar",
    "cost": {
      "body": [
        1792,
        1648
      ],
      "total": [
        3444,
        3300
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      87.93,
      87.96,
      87.93
    ],
    "error": 3.45,
    "count": 34
  },
  {
    "id": "sedan",
    "ref": "sedan-bmw-f30.png",
    "cues": "BMW F30 · long hood, rear-set cabin, paired grille",
    "cost": {
      "body": [
        1344,
        1394
      ],
      "total": [
        2980,
        3046
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      90.85,
      91.88,
      90.85
    ],
    "error": 4.83,
    "count": 32
  },
  {
    "id": "police",
    "ref": "police-ford-crown-victoria.png",
    "cues": "Crown Victoria · long rear deck, push bar, roof lights",
    "cost": {
      "body": [
        1428,
        1416
      ],
      "total": [
        3088,
        3076
      ],
      "passes": [
        11,
        11
      ]
    },
    "overlaps": [
      88.29,
      91.25,
      88.29
    ],
    "error": 3.54,
    "count": 38
  },
  {
    "id": "sport",
    "ref": "sport-porsche-718-gt4.png",
    "cues": "718 Cayman GT4 · raised fenders, teardrop canopy, fixed wing",
    "cost": {
      "body": [
        1356,
        1380
      ],
      "total": [
        2992,
        3032
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      91.44,
      91.01,
      91.44
    ],
    "error": 2.92,
    "count": 32
  },
  {
    "id": "suv",
    "ref": "suv-ford-explorer.png",
    "cues": "2017 Explorer · high square nose, dark pillars, roof rails",
    "cost": {
      "body": [
        1332,
        1390
      ],
      "total": [
        2968,
        3026
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      93.57,
      94.79,
      93.57
    ],
    "error": 2.45,
    "count": 30
  },
  {
    "id": "wagon",
    "ref": "wagon-mercedes-s123.png",
    "cues": "W123 estate · upright grille, long level roof, tall rear glass",
    "cost": {
      "body": [
        1390,
        1418
      ],
      "total": [
        3026,
        3054
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      90.5,
      91.91,
      90.5
    ],
    "error": 4.07,
    "count": 29
  },
  {
    "id": "rs6",
    "ref": "rs6-audi-rs6-avant.png",
    "cues": "C8 Avant · low roof, flared shoulders, raked hatch",
    "cost": {
      "body": [
        1458,
        1474
      ],
      "total": [
        3094,
        3126
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      90.91,
      92.23,
      90.91
    ],
    "error": 3.97,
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
        352
      ],
      "total": [
        896,
        760
      ],
      "passes": [
        3,
        3
      ]
    },
    "overlaps": [],
    "error": 2.03,
    "count": 8
  },
  {
    "id": "roadBike",
    "ref": "land/road-bike.png",
    "cues": "Thin tires, drop bars, high saddle",
    "cost": {
      "body": [
        368,
        392
      ],
      "total": [
        936,
        800
      ],
      "passes": [
        3,
        3
      ]
    },
    "overlaps": [],
    "error": 1.37,
    "count": 9
  },
  {
    "id": "mountainBike",
    "ref": "land/mountain-bike.png",
    "cues": "Sloping top tube, wide bars, thick tires",
    "cost": {
      "body": [
        328,
        328
      ],
      "total": [
        896,
        736
      ],
      "passes": [
        3,
        3
      ]
    },
    "overlaps": [],
    "error": 2.54,
    "count": 8
  },
  {
    "id": "scooter",
    "ref": "land/scooter.png",
    "cues": "Step-through floor, curved leg shield",
    "cost": {
      "body": [
        228,
        244
      ],
      "total": [
        920,
        912
      ],
      "passes": [
        7,
        7
      ]
    },
    "overlaps": [],
    "error": 3.75,
    "count": 9
  },
  {
    "id": "dirtBike",
    "ref": "land/dirt-bike.png",
    "cues": "High mudguard, slim saddle, tall fork",
    "cost": {
      "body": [
        252,
        272
      ],
      "total": [
        1120,
        980
      ],
      "passes": [
        7,
        7
      ]
    },
    "overlaps": [],
    "error": 3.75,
    "count": 8
  },
  {
    "id": "sportBike",
    "ref": "land/sport-bike.png",
    "cues": "Full fairing, low bars, raised tail",
    "cost": {
      "body": [
        252,
        264
      ],
      "total": [
        944,
        932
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
    "id": "cruiser",
    "ref": "land/cruiser.png",
    "cues": "Low seat, swept bars, raked fork",
    "cost": {
      "body": [
        264,
        284
      ],
      "total": [
        956,
        952
      ],
      "passes": [
        7,
        7
      ]
    },
    "overlaps": [],
    "error": 4.38,
    "count": 9
  },
  {
    "id": "snowmobile",
    "ref": "winter/snowmobile.png",
    "cues": "Two front skis, long saddle, single rear track",
    "cost": {
      "body": [
        312,
        296
      ],
      "total": [
        1444,
        644
      ],
      "passes": [
        9,
        5
      ]
    },
    "overlaps": [
      85.42,
      86.84,
      85.42
    ],
    "error": 4.52,
    "count": 80
  },
  {
    "id": "humvee",
    "ref": "land/humvee.png",
    "cues": "Wide square hood, low cab",
    "cost": {
      "body": [
        300,
        300
      ],
      "total": [
        1760,
        1760
      ],
      "passes": [
        11,
        11
      ]
    },
    "overlaps": [
      88.35,
      91.26,
      88.35
    ],
    "error": 4.3,
    "count": 32
  },
  {
    "id": "tank",
    "ref": "land/abrams.png",
    "cues": "Low tracked hull, angular turret outline",
    "cost": {
      "body": [
        684,
        740
      ],
      "total": [
        1484,
        1540
      ],
      "passes": [
        7,
        7
      ]
    },
    "overlaps": [
      87.77,
      85.72,
      87.77
    ],
    "error": 3.42,
    "count": 40
  },
  {
    "id": "fireEngine",
    "ref": "land/fire-engine.png",
    "cues": "Flat cab, roof ladder, side lockers",
    "cost": {
      "body": [
        576,
        564
      ],
      "total": [
        2044,
        2032
      ],
      "passes": [
        13,
        13
      ]
    },
    "overlaps": [
      91.54,
      87.8,
      91.54
    ],
    "error": 4.23,
    "count": 15
  },
  {
    "id": "plow",
    "ref": "winter/snowplow.png",
    "cues": "Angled yellow blade, high steel bed, rear spreader",
    "cost": {
      "body": [
        400,
        400
      ],
      "total": [
        1748,
        1748
      ],
      "passes": [
        11,
        11
      ]
    },
    "overlaps": [
      92.39,
      86.44,
      92.39
    ],
    "error": 4.98,
    "count": 31
  },
  {
    "id": "bus",
    "ref": "land/city-bus.png",
    "cues": "Flat nose, continuous left windows, right doors",
    "cost": {
      "body": [
        396,
        420
      ],
      "total": [
        1696,
        1720
      ],
      "passes": [
        9,
        9
      ]
    },
    "overlaps": [
      95.04,
      95.45,
      95.04
    ],
    "error": 2.73,
    "count": 18
  },
  {
    "id": "schoolBus",
    "ref": "land/school-bus.png",
    "cues": "Projecting hood, rub rails, left stop arm",
    "cost": {
      "body": [
        360,
        384
      ],
      "total": [
        1714,
        1738
      ],
      "passes": [
        11,
        11
      ]
    },
    "overlaps": [
      95.27,
      96.87,
      95.27
    ],
    "error": 2.73,
    "count": 20
  },
  {
    "id": "plane",
    "ref": "air/cessna-172.png",
    "cues": "Strut-braced high wing, tricycle gear",
    "cost": {
      "body": [
        778,
        778
      ],
      "total": [
        1524,
        1524
      ],
      "passes": [
        8,
        8
      ]
    },
    "overlaps": [
      94.35,
      88.18,
      94.35
    ],
    "error": 4.83,
    "count": 38
  },
  {
    "id": "cub",
    "ref": "air/super-cub.png",
    "cues": "Slim tandem cabin, paired floats",
    "cost": {
      "body": [
        1020,
        1020
      ],
      "total": [
        1178,
        1178
      ],
      "passes": [
        5,
        5
      ]
    },
    "overlaps": [
      92.07,
      87.36,
      92.07
    ],
    "error": 4.52,
    "count": 40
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
      94.38,
      92.77,
      94.38
    ],
    "error": 4.2,
    "count": 39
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
      90.65,
      97.11,
      90.65
    ],
    "error": 3.05,
    "count": 40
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
      90.65,
      97.11,
      90.65
    ],
    "error": 3.05,
    "count": 40
  },
  {
    "id": "glider",
    "ref": "air/hang-glider.png",
    "cues": "Swept delta, kingpost, triangular control frame",
    "cost": {
      "body": [
        276,
        276
      ],
      "total": [
        276,
        276
      ],
      "passes": [
        1,
        1
      ]
    },
    "overlaps": [],
    "error": 0.08,
    "count": 7
  },
  {
    "id": "gyro",
    "ref": "air/gyrocopter.png",
    "cues": "Open tandem pod, pusher, mast, low tail boom",
    "cost": {
      "body": [
        428,
        428
      ],
      "total": [
        1126,
        1126
      ],
      "passes": [
        6,
        6
      ]
    },
    "overlaps": [
      92.5,
      91.28,
      92.5
    ],
    "error": 4.98,
    "count": 37
  },
  {
    "id": "sleigh",
    "ref": "winter/sleigh.png",
    "cues": "Raised back, curled runners, two-seat bench, sack and rim lights",
    "cost": {
      "body": [
        768,
        704
      ],
      "total": [
        5520,
        5952
      ],
      "passes": [
        43,
        43
      ]
    },
    "overlaps": [
      87.71,
      85.73,
      87.71
    ],
    "error": 4.02,
    "count": 79
  },
  {
    "id": "md500",
    "ref": "air/md-500.png",
    "cues": "Egg canopy, slender boom, skids",
    "cost": {
      "body": [
        716,
        716
      ],
      "total": [
        1028,
        1028
      ],
      "passes": [
        6,
        6
      ]
    },
    "overlaps": [
      90.56,
      89.68,
      90.56
    ],
    "error": 4.73,
    "count": 42
  },
  {
    "id": "apache",
    "ref": "air/apache.png",
    "cues": "Stepped tandem canopy, cheek fairings, stub wings",
    "cost": {
      "body": [
        678,
        678
      ],
      "total": [
        1014,
        1014
      ],
      "passes": [
        8,
        8
      ]
    },
    "overlaps": [
      89.27,
      89.08,
      89.27
    ],
    "error": 4.58,
    "count": 39
  },
  {
    "id": "f16",
    "ref": "air/falcon.png",
    "cues": "Bubble canopy, chin intake, swept wings, single fin",
    "cost": {
      "body": [
        998,
        998
      ],
      "total": [
        1814,
        1814
      ],
      "passes": [
        10,
        10
      ]
    },
    "overlaps": [
      92.32,
      91.82,
      92.32
    ],
    "error": 3.05,
    "count": 39
  },
  {
    "id": "jet",
    "ref": "air/dragonfly.png",
    "cues": "Broad canopy, straight wings, paired tip tanks",
    "cost": {
      "body": [
        1040,
        1040
      ],
      "total": [
        1868,
        1868
      ],
      "passes": [
        10,
        10
      ]
    },
    "overlaps": [
      91.3,
      87.85,
      91.3
    ],
    "error": 4.3,
    "count": 40
  },
  {
    "id": "runabout",
    "ref": "water/bowrider.png",
    "cues": "Open bow, split windscreen, single outboard",
    "cost": {
      "body": [
        683,
        688
      ],
      "total": [
        719,
        724
      ],
      "passes": [
        2,
        2
      ]
    },
    "overlaps": [
      88.14,
      94.63,
      88.14
    ],
    "error": 2.55,
    "count": 24
  },
  {
    "id": "seaPickle",
    "ref": "water/sea-pickle.png",
    "cues": "Shared bowrider hull, green finish, existing bow fixture",
    "cost": {
      "body": [
        683,
        688
      ],
      "total": [
        835,
        840
      ],
      "passes": [
        4,
        4
      ]
    },
    "overlaps": [
      88.26,
      94.84,
      88.26
    ],
    "error": 2.55,
    "count": 24
  },
  {
    "id": "speedboat",
    "ref": "water/speedboat.png",
    "cues": "Long closed foredeck, aft cockpit, deep V",
    "cost": {
      "body": [
        1195,
        1200
      ],
      "total": [
        1231,
        1236
      ],
      "passes": [
        2,
        2
      ]
    },
    "overlaps": [
      91.31,
      91.1,
      91.31
    ],
    "error": 3.36,
    "count": 23
  },
  {
    "id": "jetski",
    "ref": "water/jet-ski.png",
    "cues": "Pointed cowl, narrow saddle, rear step",
    "cost": {
      "body": [
        320,
        328
      ],
      "total": [
        356,
        364
      ],
      "passes": [
        2,
        2
      ]
    },
    "overlaps": [
      88.03,
      95.72,
      88.03
    ],
    "error": 3.2,
    "count": 23
  },
  {
    "id": "sloop",
    "ref": "water/sailboat.png",
    "cues": "Single mast, two sails, fin keel",
    "cost": {
      "body": [
        516,
        516
      ],
      "total": [
        600,
        600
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
        608
      ],
      "total": [
        668,
        656
      ],
      "passes": [
        2,
        2
      ]
    },
    "overlaps": [
      86.66,
      95.5,
      86.66
    ],
    "error": 4.95,
    "count": 23
  },
  {
    "id": "reindeer",
    "ref": "winter/reindeer.png",
    "cues": "Standing pose · articulated legs, pale rump, branching antlers and bell",
    "error": 0.95
  },
  {
    "id": "team",
    "ref": "winter/team.png",
    "cues": "Four pairs · full harness · 2 m between rows"
  }
];
