$(document).ready(function(){
    
    (function($) {
        "use strict";

    
    jQuery.validator.addMethod('answercheck', function (value, element) {
        return this.optional(element) || /^\bcat\b$/.test(value)
    }, "type the correct answer -_-");

    // validate contactForm form
    $(function() {
        $('#contactForm').validate({
            rules: {
                name: {
                    required: true,
                    minlength: 2
                },
                subject: {
                    required: true,
                    minlength: 4
                },
                number: {
                    required: true,
                    minlength: 5
                },
                email: {
                    required: true,
                    email: true
                },
                message: {
                    required: true,
                    minlength: 20
                }
            },
            messages: {
                name: {
                    required: "Please enter your name",
                    minlength: "Your name must be at least 2 characters"
                },
                subject: {
                    required: "Please enter a subject",
                    minlength: "Your subject must be at least 4 characters"
                },
                number: {
                    required: "Please enter your phone number",
                    minlength: "Your phone number must be at least 5 characters"
                },
                email: {
                    required: "Please enter your email address"
                },
                message: {
                    required: "Please write a message",
                    minlength: "Please tell us a little more (at least 20 characters)"
                }
            },
            submitHandler: function(form) {
                // Where messages go: a form service set in Admin > Website settings
                // (e.g. Formspree), otherwise contact_process.php on PHP hosting,
                // otherwise the visitor's email app.
                var site = window.FSC_SITE || {};
                var endpoint = site.formEndpoint || "contact_process.php";
                function done() {
                    $('#contactForm :input').attr('disabled', 'disabled');
                    $(form).after('<div class="alert alert-success mt-4">Thank you, your message has been sent. We will get back to you shortly.</div>');
                }
                function mailFallback() {
                    var f = form.elements;
                    var to = site.email || "info@fairmontshipping.com";
                    var body = f.message.value + "\n\n" + f.name.value + "\n" + f.email.value;
                    window.location.href = "mailto:" + to + "?subject=" + encodeURIComponent(f.subject.value) + "&body=" + encodeURIComponent(body);
                }
                $.ajax({
                    type: "POST", url: endpoint, data: $(form).serialize(),
                    headers: { "Accept": "application/json" }
                }).done(function (res, status, xhr) {
                    // On static hosts (GitHub Pages) the .php file is returned as text instead of running.
                    var ct = (xhr.getResponseHeader("Content-Type") || "");
                    if (!site.formEndpoint && /text\/(plain|html)/.test(ct) && /<\?php/.test(String(res))) return mailFallback();
                    done();
                }).fail(function () {
                    if (!site.formEndpoint) return mailFallback();
                    $(form).after('<div class="alert alert-danger mt-4">Sorry, your message could not be sent. Please email or call us instead.</div>');
                });
            }
        })
    })
        
 })(jQuery)
})