<?php
// Contact form handler for PHP hosting. On GitHub Pages / static hosts this
// file doesn't run; the form then uses the "Form service URL" set in
// Admin > Website settings, or falls back to opening the visitor's email app.

$to = "info@fairmontshipping.com"; // <-- change to the inbox that should receive enquiries

function clean($v) { return trim(str_replace(array("\r", "\n"), " ", strip_tags($v ?? ""))); }

$name    = clean($_POST['name'] ?? '');
$from    = filter_var($_POST['email'] ?? '', FILTER_VALIDATE_EMAIL);
$subject = clean($_POST['subject'] ?? 'Website enquiry');
$message = trim(strip_tags($_POST['message'] ?? ''));

if (!$name || !$from || !$message) {
    http_response_code(400);
    exit('Missing fields');
}

$headers  = "From: Fairmont Shipping Website <no-reply@" . preg_replace('/^www\./', '', $_SERVER['HTTP_HOST'] ?? 'localhost') . ">\r\n";
$headers .= "Reply-To: " . $from . "\r\n";
$headers .= "Content-Type: text/plain; charset=UTF-8\r\n";

$body = "New enquiry from the Fairmont Shipping Corporation website\n\n"
      . "Name: $name\nEmail: $from\nSubject: $subject\n\n$message\n";

if (mail($to, "Website enquiry: " . $subject, $body, $headers)) {
    header('Content-Type: application/json');
    echo json_encode(array('ok' => true));
} else {
    http_response_code(500);
    echo 'Mail could not be sent';
}
