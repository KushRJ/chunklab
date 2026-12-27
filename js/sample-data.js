// Bundled sample documents and labelled QA pairs for ChunkLab.
// Everything here is fictional, invented for this demo, and embedded as a
// JS module so the app works instantly and from file:// with no fetch.

export const SAMPLE_DOCS = [
  {
    id: "harborline-sop",
    title: "Harborline Freight — Warehouse, Cold-Chain & Claims SOP (fictional)",
    text: `Harborline Freight Operations Manual
Document owner: Warehouse Operations. Version 4.2, effective for all regional depots. This manual covers receiving, storage, cold-chain handling, damage reporting, customer claims, refunds and escalation for Harborline Freight, a fictional logistics company invented for this demo.

Section: Receiving and inspection
Every inbound pallet must be scanned against the advance shipping notice before it is moved from the dock. Drivers wait in the marked holding lane while the receiving clerk checks seal numbers against the bill of lading. If a seal is broken or a seal number does not match, the clerk photographs the trailer, notes the discrepancy on the receiving log, and notifies the shift supervisor within 30 minutes. Shortages of more than two cartons on a single pallet are treated as a receiving exception and the supplier is contacted the same business day. Pallets that pass inspection are labelled with a location barcode and moved to putaway within four hours of arrival. Forklift operators must not stack pallets higher than three levels in the general storage aisles, and any pallet with visible leaning is re-wrapped before putaway.

Section: Storage and inventory accuracy
Cycle counts run every Tuesday and Friday, covering one aisle per count so that the whole warehouse is counted every six weeks. A variance above 1.5 percent on any SKU triggers a recount by a second counter and, if the variance holds, an inventory adjustment approved by the depot manager. Hazardous materials are stored only in the bunded cage in Aisle 9, and the cage log is signed at every shift change. Fast-moving SKUs are slotted in the golden zone between knee and shoulder height to reduce pick errors and strain injuries. Pickers use voice-directed picking for orders above twenty lines; smaller orders are picked from printed lists and double-checked at the packing bench.

Section: Cold-chain handling
Refrigerated goods must be moved from the dock into the chill chamber within 45 minutes of unloading. The chill chamber is held between 2 and 5 degrees Celsius, and its temperature logger is downloaded every morning by the quality technician. If the chamber temperature rises above 8 degrees Celsius for more than 20 minutes, all affected stock is quarantined, tagged with a red hold label, and assessed by the quality manager before any of it is released. Frozen goods travel in validated insulated totes with gel packs conditioned for at least 12 hours. Drivers carrying cold-chain freight check the vehicle refrigeration unit at every stop and record the reading on the route sheet. A vehicle that cannot hold temperature is swapped at the nearest depot and the load is transferred under supervision.

Section: Damaged goods and exceptions
When a carton arrives crushed, wet or leaking, the receiving clerk segregates it in the exceptions bay and photographs all six sides. The damage report is filed in the warehouse system before the end of the shift, with the supplier lot number and the purchase order reference. Leaking chemicals are never opened by warehouse staff; the safety officer is called and the area is cordoned off until it is cleared. Customers who receive a damaged parcel should keep the packaging and report the damage within 7 days of delivery so that the carrier inspection can be arranged. Refused deliveries are returned to the depot the same day and booked back into stock only after a full contents check.

Section: Customer claims
A customer claim for loss or damage must be filed within 14 days of the delivery date, or within 14 days of the expected delivery date for a parcel that never arrived. Claims are acknowledged within two business days with a claim reference number. The standard liability limit is $250 per parcel unless the sender purchased declared-value cover at booking. Declared-value cover raises the limit to the declared amount, up to a maximum of $5,000 per parcel. Photographic evidence of damage and the original invoice are required for claims above $100. Claims are decided within 10 business days of receiving complete documentation, and approved claim payments are issued by bank transfer within five business days of the decision. Fraudulent claims are referred to the loss-prevention team and the account is suspended pending investigation.

Section: Refunds and billing
Freight charges are refunded in full when Harborline misses a guaranteed delivery window for reasons within its control. A refund request must quote the consignment number and the invoice number. Refunds are credited to the original payment method within 7 to 10 business days. Surcharges for remote-area delivery and residential delivery are not refundable once the delivery attempt has been made. Customers who believe they were billed for the wrong weight may request a reweigh report; the depot retains dimensioner records for 90 days. Repeated billing disputes on the same account are escalated to the revenue assurance team for a full audit.

Section: Escalation and service recovery
Front-line agents may offer a goodwill credit of up to $40 without supervisor approval. Credits between $40 and $200 require a team-lead approval, and anything above $200 requires the depot manager. A customer who has contacted Harborline three times about the same consignment is automatically escalated to the service recovery desk, which must call the customer within one business day. Service recovery agents can authorise expedited re-delivery at no charge. Every escalation is logged with a root-cause code, and the weekly operations review examines the five most common codes. Staff must never promise a delivery time that the route plan cannot meet, even to end a difficult call.`,
  },
  {
    id: "acme-it-policy",
    title: "Northbeam Software — IT Access & Equipment Policy (fictional)",
    text: `Northbeam Software IT Policy
This policy applies to all employees and contractors of Northbeam Software, a fictional company invented for this demo. It covers accounts, passwords, remote access, equipment and acceptable use.

Accounts and passwords
Every employee receives a single sign-on account on their first day, provisioned by IT after the signed contract is received. Passwords must be at least 14 characters long and must not be reused from personal accounts. Multi-factor authentication is mandatory for email, VPN and all production systems, using an authenticator app or a hardware security key. SMS codes are not permitted as a second factor because of SIM-swap risk. Password managers are provided to every employee, and storing passwords in spreadsheets or chat messages is a disciplinary matter. Accounts are locked after 10 failed sign-in attempts and are unlocked by the help desk after identity verification.

Remote access
The company VPN must be used on public Wi-Fi, and split tunnelling is disabled so that all traffic passes through the corporate gateway. Production systems are reachable only from managed devices with disk encryption enabled. Contractors receive time-boxed access that expires automatically at the end of their engagement, and extensions require a manager's written approval. Personal devices may access email through the managed mail app but cannot download attachments to local storage.

Equipment
New joiners receive a laptop, a headset and a monitor allowance of $300 for a home-office display. Laptops are refreshed every three years, or sooner if the battery health falls below 80 percent. A lost or stolen laptop must be reported to IT within one hour so that remote wipe can be triggered. Employees leaving the company return all equipment within five business days of their last day, and final pay may be adjusted for unreturned items where the law permits. Repairs are arranged through the help desk; unauthorised repairs void the warranty and may be charged back to the employee's department.

Acceptable use
Company systems are for business use, with reasonable personal use permitted outside working hours. Installing unapproved software that processes customer data is prohibited. Customer data must never be pasted into public AI chatbots or personal cloud storage. Suspected phishing emails should be reported with the phish button rather than forwarded, and anyone who has entered credentials on a suspicious page must call the help desk immediately so the password can be rotated.`,
  },
  {
    id: "brightpath-policy",
    title: "Brightpath Clinics — Appointments, Billing & Privacy Policy (fictional)",
    text: `Brightpath Clinics Patient Policy
Brightpath Clinics is a fictional healthcare provider invented for this demo. This policy explains how appointments, cancellations, billing, insurance and medical records work at our clinics.

Booking and cancelling appointments
Appointments can be booked online, by phone, or at the front desk up to eight weeks in advance. New patients should arrive 15 minutes early to complete registration forms and bring a photo ID and their insurance card. Cancellations made at least 24 hours before the appointment are free of charge. A late cancellation or a missed appointment incurs a $35 no-show fee, which is waived for the first occurrence each calendar year. If a clinician is running more than 30 minutes late, the front desk will offer to rebook the appointment at no charge. Telehealth appointments require a private space and a device with a camera; the joining link is sent by text message 10 minutes before the appointment starts.

Billing and insurance
Brightpath Clinics bills most major insurers directly. Patients are responsible for any co-pay at the time of the visit, and for charges their insurer declines. Self-pay patients receive a 20 percent discount when the bill is settled on the day of treatment. Itemised statements are available on request, and billing questions are answered by the accounts team within three business days. Payment plans of up to six monthly instalments are available for balances above $200 with no interest charged. Accounts more than 90 days overdue may be referred to a collections agency after two written reminders.

Prescriptions and test results
Repeat prescriptions can be requested through the patient portal and are ready for collection within two business days. Controlled medicines require a clinician review at least every three months. Routine test results are released to the patient portal within five business days, and a clinician contacts the patient directly about any result that needs urgent follow-up. Patients may request a copy of their medical records at any time; records are provided within 30 days, and a fee of $15 applies to printed copies longer than fifty pages.

Privacy
Medical records are shared with other providers only with the patient's written consent, except in a medical emergency. Staff access to records is logged and audited monthly. Patients may ask for a correction to their record, and the clinic responds to correction requests within 30 days.`,
  },
];

// Labelled QA pairs. A hit = every keyword phrase appears in the top-k
// retrieved chunks. Keywords are verbatim phrases from the documents.
export const QA_PAIRS = [
  { id: "q1", docId: "harborline-sop", question: "How quickly must refrigerated goods be moved into the chill chamber?", keywords: ["45 minutes", "chill chamber"] },
  { id: "q2", docId: "harborline-sop", question: "What is the standard liability limit per parcel for a claim?", keywords: ["$250 per parcel"] },
  { id: "q3", docId: "harborline-sop", question: "Within how many days must a customer claim for loss or damage be filed?", keywords: ["14 days"] },
  { id: "q4", docId: "harborline-sop", question: "What happens if the chill chamber temperature rises too high for too long?", keywords: ["quarantined", "red hold label"] },
  { id: "q5", docId: "harborline-sop", question: "How large a goodwill credit can a front-line agent offer without supervisor approval?", keywords: ["$40"] },
  { id: "q6", docId: "harborline-sop", question: "How long are dimensioner records retained for billing disputes?", keywords: ["90 days"] },
  { id: "q7", docId: "acme-it-policy", question: "How long must passwords be and is multi-factor authentication required?", keywords: ["14 characters", "multi-factor"] },
  { id: "q8", docId: "acme-it-policy", question: "How soon must a lost or stolen laptop be reported to IT?", keywords: ["within one hour", "remote wipe"] },
  { id: "q9", docId: "acme-it-policy", question: "Are SMS codes allowed as a second factor?", keywords: ["sms codes are not permitted"] },
  { id: "q10", docId: "brightpath-policy", question: "What is the fee for a missed appointment or late cancellation?", keywords: ["$35 no-show fee"] },
  { id: "q11", docId: "brightpath-policy", question: "How far in advance can appointments be booked?", keywords: ["eight weeks"] },
  { id: "q12", docId: "brightpath-policy", question: "What discount do self-pay patients get for settling on the day?", keywords: ["20 percent discount"] },
];

export function qaForDoc(docId) {
  return QA_PAIRS.filter((q) => q.docId === docId);
}
