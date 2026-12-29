// What differs between the sites that use this conversation code (the portfolio, the travel site and Fox & Fern).
// The table with what visitors sent, and how its status changes when an admin or the visitor writes.
export const TABLE = "inquiries";
export const STATUS_AFTER_REPLY = "CASE status WHEN 'new' THEN 'answered' ELSE status END";
export const STATUS_AFTER_ANSWER = "CASE WHEN status IN ('answered', 'closed') THEN 'new' ELSE status END";
export const FROM_NAME = "Gredin Travel Advisor";
export const SUBJECT = "Your trip request";
export const SENT_WITH = "the contact form on travel.starlight-dogfood.me";
// The request's number goes at the end.
export const ADMIN_LINK = "https://travel.starlight-dogfood.me/admin/#requests=";

// The visitors' own list of what they sent, on their account page. received_id in it is the id in TABLE.
export const ACCOUNT_LIST = "trip_requests";
export const ACCOUNT_LINK = "https://travel.starlight-dogfood.me/account/#replies";
