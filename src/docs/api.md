Base Backend URL - http://127.0.0.1:8000

APIs

1. Register a client
Endpoint: {{baseUrl}}/v1/clients
Request:
Method: POST
- Authorization — No Auth
- Body — None
Expected response 201 Created.

Response:
{
  "token": "generated_installation_token"
}

2. Submit a product for analysis
Endpoint: {{baseUrl}}/v1/analyse
Request:
Method: POST
Headers
Key	Value
Authorization	Bearer {{token}}
Content-Type	application/json

Body --> raw --> JSON
{
  "productName": "Mother Dairy Paneer",
  "Added Sugar Per 100 g": "0 g",
  "Calcium Per 100 g": "0.9 g",
  "Cholesterol Per 100 g": "37.8 mg",
  "Country of Origin": "India",
  "Customer Care Details": "Email: info@blinkit.com",
  "Description": "With smooth, soft and uniform texture, Mother Dairy Paneer is rich in protein and fat contents. An important part of Indian diet, fresh and soft paneer can be grilled, barbequed or cooked with gravies for preparing delectable Indian cuisines.",
  "Disclaimer": "Every effort is made to maintain the accuracy of all information. However, actual product packaging and materials may contain more and/or different information. It is recommended not to solely rely on the information presented.",
  "Energy Per 100 g": "271 kcal",
  "FSSAI License": "10014011001895",
  "Ingredients": "Milk Solids, Acidity Regulator (INS 263), Preservative (Naturally Sourced Food Protectant - INS 234)",
  "Key Features": "Rich in proteins With soft and smooth texture",
  "Manufacturer's Name and Address": "Mother Dairy Fruit & Vegetable Private Limited, 9KM, ETAWAH-MAINPURI ROAD, SH-83, Vaidpura, Teh. SAIFAL, DIST. ETAWAH, Etawah, Uttar Pradesh-206002",
  "Protein Per 100 g": "18 g",
  "Return Policy": "Only Replacement of the item is permitted, within 72 hours of purchase, if it is found to be of poor quality, damaged or incorrect. If the item is incorrect, please ensure that it is sealed, unused, and in original condition.",
  "Saturated Fat Per 100 g": "14.7 g",
  "Seller": "Zomato Hyperpure Private Limited Tower A, Unit No. 1,2 & 3 (Ground Floor), Unitech Business Zone, Nirvana Country, South City 2, Sector 50, Gurgaon 122018",
  "Seller FSSAI": "10020064002537",
  "Serve Size": "20 g",
  "Shelf Life": "15 days",
  "Sodium Per 100 g": "66 mg",
  "Sugar Profile": "No Added Sugar",
  "Total Carbohydrates Per 100 g": "2.5 g",
  "Total Fat Per 100 g": "21 g",
  "Total Sugar Per 100 g": "2.5 g",
  "Trans Fat Per 100 g": "0 g",
  "Unit": "200 g"
}

Endpoint 2 can return either response.

- **200 OK** returns the analysis immediately. Display a `complete` or `partial` report using the response format below. Skip Endpoint 3 even if the response contains a `jobId`.
- **202 Accepted** returns a pending job. Use its `jobId` and `requestId` for Endpoint 3.

Pending response from Endpoint 2 or 3

202 Accepted
{
  "requestId": "generated-request-uuid",
  "jobId": "generated-job-uuid",
  "status": "queued"
}

3. Retrieve the analysis
Make the first request 30 seconds after Endpoint 2 returns 202. Repeat every 30 seconds while the job is queued or running. On HTTP 200, stop polling and display the same report as Endpoint 2 for `complete` or `partial`. If the job `failed`, offer a retry.

Endpoint: {{baseUrl}}/v1/analyse/{{jobId}}?requestId={{requestId}}
Request:
Method: GET
Headers
Key	Value
Authorization	Bearer {{token}}
HTTP status	Analysis status	Meaning
202	queued	Waiting for worker
202	running	Analysis in progress
200	complete	All ingredients analysed
200	partial	Some analysis unavailable or insufficient evidence
200	failed	No analysis available

Response body example

{
    "requestId": "c3e5830a-23cb-409c-a74a-8b664c067783",
    "jobId": "eba613f3-a2c0-4234-8a2d-7395adacb55e",
    "status": "complete",
    "reason": null,
    "prdId": 1,
    "prdName": "Coca-Cola Diet Coke Soft Drink",
    "prdType": "Soft Drink",
    "prdImage": null,
    "price": null,
    "country": "India",
    "fssai_license": "10012022000261",
    "ingredients_name_list": [
        "Carbonated Water",
        "338",
        "331(III)",
        "951",
        "950",
        "211",
        "Caffeine",
        "150D",
        "Natural Flavouring Substances"
    ],
    "ingredients_table_id_list": [
        8,
        4,
        3,
        6,
        5,
        2,
        7,
        1,
        9
    ],
    "prdFeatures": "Distinctively crisp, cola taste with refreshing fizz Zero Sugar and Zero Calories with no compromise on refreshment Stylish, modern, and iconic silver pack Made for people with taste—confident, contemporary, and lifestyle-focused Contains caffeine; Vegetarian (FSSAI); best served chilled 330ml can – grab-and-go, recyclable; best served chilled",
    "nutrition": {
        "energy": [
            {
                "value": 0,
                "unit": "kcal",
                "basis": "per_100_g",
                "source": "Energy Per 100 g",
                "original": "0 kcal"
            },
            {
                "value": 0,
                "unit": "kcal",
                "basis": "per_100_ml",
                "source": "Nutrition Information",
                "original": "Energy 0 kcal"
            }
        ],
        "sodium": [
            {
                "value": 8.3,
                "unit": "mg",
                "basis": "per_100_g",
                "source": "Sodium Per 100 g",
                "original": "8.3 mg"
            },
            {
                "value": 8.3,
                "unit": "mg",
                "basis": "per_100_ml",
                "source": "Nutrition Information",
                "original": "Sodium 8.3 mg"
            }
        ],
        "protein": [
            {
                "value": 0,
                "unit": "g",
                "basis": "per_100_g",
                "source": "Protein Per 100 g",
                "original": "0 g"
            },
            {
                "value": 0,
                "unit": "g",
                "basis": "per_100_ml",
                "source": "Nutrition Information",
                "original": "Protein 0 g"
            }
        ],
        "total_fat": [
            {
                "value": 0,
                "unit": "g",
                "basis": "per_100_g",
                "source": "Total Fat Per 100 g",
                "original": "0 g"
            },
            {
                "value": 0,
                "unit": "g",
                "basis": "per_100_ml",
                "source": "Nutrition Information",
                "original": "Total fat 0 g"
            }
        ],
        "added_sugar": [
            {
                "value": 0,
                "unit": "g",
                "basis": "per_100_g",
                "source": "Added Sugar Per 100 g",
                "original": "0 g"
            },
            {
                "value": 0,
                "unit": "g",
                "basis": "per_100_ml",
                "source": "Nutrition Information",
                "original": "Added sugars 0 g"
            }
        ],
        "total_sugar": [
            {
                "value": 0,
                "unit": "g",
                "basis": "per_100_g",
                "source": "Total Sugar Per 100 g",
                "original": "0 g"
            },
            {
                "value": 0,
                "unit": "g",
                "basis": "per_100_ml",
                "source": "Nutrition Information",
                "original": "Total sugars 0 g"
            }
        ],
        "carbohydrate": [
            {
                "value": 0,
                "unit": "g",
                "basis": "per_100_g",
                "source": "Total Carbohydrates Per 100 g",
                "original": "0 g"
            },
            {
                "value": 0,
                "unit": "g",
                "basis": "per_100_ml",
                "source": "Nutrition Information",
                "original": "Carbohydrate 0 g"
            }
        ]
    },
    "seller": "BLINK COMMERCE PRIVATE LIMITED Tower A, Unit No. 1,2 & 3 (Ground Floor), Unitech Business Zone, Nirvana Country, South City 2, Sector 50, Gurgaon 122018",
    "size": "330 ml",
    "serveSize": "200 ml",
    "shelfLife": "120 days",
    "prdHealthScore": null,
    "contaminantStudy": null,
    "isPrdAnalysed": true,
    "lastAnalysisDate": "2026-12-22T17:24:01.243403Z",
    "prdFlags": [
        "CONTAINS_CAFFEINE"
    ],
    "ingredients": [
        {
            "ingId": 8,
            "ingStandardName": "Carbonated water",
            "ingCanonicalNameList": [
                "carbonated water",
                "sparkling water",
                "soda water",
                "club soda"
            ],
            "ingType": "beverage base",
            "ingHealthScore": null,
            "ingHealthCategory": "Neutral",
            "ingUsage": "Used as a base in soft drinks, sparkling water, and mixers.",
            "ingRisks": "Potential mild enamel erosion if consumed excessively over prolonged periods due to carbonic acid.",
            "isIngAnalysed": true,
            "lastAnalysisDate": "2026-12-22T17:24:01.217196Z",
            "diseaseLinkedToIng": "Associated with dental enamel erosion in high intake.",
            "studyLinks": [],
            "analysisStatus": "analysed",
            "processingCategory": "processed",
            "labelText": null,
            "source": "ai_estimate"
        },
        {
            "ingId": 4,
            "ingStandardName": "Phosphoric acid",
            "ingCanonicalNameList": [
                "phosphoric acid",
                "orthophosphoric acid",
                "E338"
            ],
            "ingType": "acidulant",
            "ingHealthScore": null,
            "ingHealthCategory": "Bad",
            "ingUsage": "Imparts tartness and regulates pH in colas and other beverages.",
            "ingRisks": "High intake linked to lower bone mineral density and adverse kidney function markers in susceptible individuals.",
            "isIngAnalysed": true,
            "lastAnalysisDate": "2026-12-22T17:24:01.221665Z",
            "diseaseLinkedToIng": "Associated with reduced bone mineral density, osteoporosis, and chronic kidney disease risk.",
            "studyLinks": [],
            "analysisStatus": "analysed",
            "processingCategory": "ultra_processed_marker",
            "labelText": null,
            "source": "ai_estimate"
        },
        {
            "ingId": 3,
            "ingStandardName": "Trisodium citrate",
            "ingCanonicalNameList": [
                "trisodium citrate",
                "sodium citrate",
                "E331(iii)"
            ],
            "ingType": "acidity regulator",
            "ingHealthScore": null,
            "ingHealthCategory": "Neutral",
            "ingUsage": "Buffers acidity and stabilizes flavor in soft drinks, jams, and dairy.",
            "ingRisks": "Generally safe; contributes to total dietary sodium, relevant for sodium-sensitive individuals.",
            "isIngAnalysed": true,
            "lastAnalysisDate": "2026-12-22T17:24:01.226050Z",
            "diseaseLinkedToIng": null,
            "studyLinks": [],
            "analysisStatus": "analysed",
            "processingCategory": "ultra_processed_marker",
            "labelText": null,
            "source": "ai_estimate"
        },
        {
            "ingId": 6,
            "ingStandardName": "Aspartame",
            "ingCanonicalNameList": [
                "aspartame",
                "E951",
                "APM"
            ],
            "ingType": "artificial sweetener",
            "ingHealthScore": null,
            "ingHealthCategory": "Bad",
            "ingUsage": "Intense non-nutritive sweetener in diet beverages, gums, and low-calorie foods.",
            "ingRisks": "Dangerous for individuals with phenylketonuria (PKU). Classified as possibly carcinogenic to humans by IARC.",
            "isIngAnalysed": true,
            "lastAnalysisDate": "2026-12-22T17:24:01.228709Z",
            "diseaseLinkedToIng": "Classified as possibly carcinogenic (Group 2B) by IARC; associated with metabolic alterations.",
            "studyLinks": [],
            "analysisStatus": "analysed",
            "processingCategory": "ultra_processed_marker",
            "labelText": null,
            "source": "ai_estimate"
        },
        {
            "ingId": 5,
            "ingStandardName": "Acesulfame potassium",
            "ingCanonicalNameList": [
                "acesulfame potassium",
                "acesulfame K",
                "Ace-K",
                "E950"
            ],
            "ingType": "artificial sweetener",
            "ingHealthScore": null,
            "ingHealthCategory": "Bad",
            "ingUsage": "Non-nutritive high-intensity sweetener blended into diet beverages and confectioneries.",
            "ingRisks": "May alter gut microbiome composition; safety evaluated by health agencies within accepted daily intake.",
            "isIngAnalysed": true,
            "lastAnalysisDate": "2026-12-22T17:24:01.231647Z",
            "diseaseLinkedToIng": "Associated with gut microbiota dysbiosis and potential glucose intolerance in animal models.",
            "studyLinks": [],
            "analysisStatus": "analysed",
            "processingCategory": "ultra_processed_marker",
            "labelText": null,
            "source": "ai_estimate"
        },
        {
            "ingId": 2,
            "ingStandardName": "Sodium benzoate",
            "ingCanonicalNameList": [
                "sodium benzoate",
                "benzoate of soda",
                "E211"
            ],
            "ingType": "preservative",
            "ingHealthScore": null,
            "ingHealthCategory": "Bad",
            "ingUsage": "Inhibits yeast and bacteria in acidic foods and carbonated drinks.",
            "ingRisks": "Can react with ascorbic acid to form carcinogenic benzene; linked to hyperactivity in children.",
            "isIngAnalysed": true,
            "lastAnalysisDate": "2026-12-22T17:24:01.235060Z",
            "diseaseLinkedToIng": "Associated with childhood hyperactivity; formation of benzene is causally linked to leukemia.",
            "studyLinks": [],
            "analysisStatus": "analysed",
            "processingCategory": "ultra_processed_marker",
            "labelText": null,
            "source": "ai_estimate"
        },
        {
            "ingId": 7,
            "ingStandardName": "Caffeine",
            "ingCanonicalNameList": [
                "caffeine",
                "1,3,7-trimethylxanthine"
            ],
            "ingType": "flavouring agent",
            "ingHealthScore": null,
            "ingHealthCategory": "Neutral",
            "ingUsage": "Acts as a central nervous system stimulant and bitter flavoring agent.",
            "ingRisks": "High doses may cause tachycardia, anxiety, and insomnia; caution advised for pregnant individuals.",
            "isIngAnalysed": true,
            "lastAnalysisDate": "2026-12-22T17:24:01.236741Z",
            "diseaseLinkedToIng": "Associated with sleep disturbances, anxiety, and transient blood pressure spikes.",
            "studyLinks": [],
            "analysisStatus": "analysed",
            "processingCategory": "processed",
            "labelText": null,
            "source": "ai_estimate"
        },
        {
            "ingId": 1,
            "ingStandardName": "Caramel IV",
            "ingCanonicalNameList": [
                "caramel IV",
                "sulphite ammonia caramel",
                "E150d"
            ],
            "ingType": "food colour",
            "ingHealthScore": null,
            "ingHealthCategory": "Bad",
            "ingUsage": "Provides brown coloration in colas, beers, and sauces.",
            "ingRisks": "Contains manufacturing byproduct 4-methylimidazole (4-MEI), a potential carcinogen.",
            "isIngAnalysed": true,
            "lastAnalysisDate": "2026-12-22T17:24:01.238706Z",
            "diseaseLinkedToIng": "Byproduct 4-MEI is causally linked to cancer in animal studies and classified as possibly carcinogenic.",
            "studyLinks": [],
            "analysisStatus": "analysed",
            "processingCategory": "ultra_processed_marker",
            "labelText": null,
            "source": "ai_estimate"
        },
        {
            "ingId": 9,
            "ingStandardName": "Natural flavouring substances",
            "ingCanonicalNameList": [
                "natural flavouring substances",
                "natural flavours",
                "natural flavorings"
            ],
            "ingType": "flavouring agent",
            "ingHealthScore": null,
            "ingHealthCategory": "Neutral",
            "ingUsage": "Provides aromatic flavor profiles extracted from natural plant or animal origins.",
            "ingRisks": "Generally safe; rare risk of allergic reactions depending on undisclosed natural source materials.",
            "isIngAnalysed": true,
            "lastAnalysisDate": "2026-12-22T17:24:01.240503Z",
            "diseaseLinkedToIng": null,
            "studyLinks": [],
            "analysisStatus": "analysed",
            "processingCategory": "ultra_processed_marker",
            "labelText": null,
            "source": "ai_estimate"
        }
    ],
    "warnings": [],
    "disclaimer": "AI-generated information. Claims and links have not been independently verified. Informational only, not medical advice."
}
