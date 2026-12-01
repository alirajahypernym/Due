"""The demo accounts of a hosted demo: one place for their sign-in emails and names.

The emails say the role (seller@, buyer1@, vendor@...) so a customer can try every
side from one short credentials sheet. They use the reserved .example domain, which can
never be a real inbox, so nothing reaches a stranger even once real email is on.
`old` lists the emails these accounts had before, so an existing demo can be renamed
in place (manage.py demo_logins)."""

DOMAIN = "duedemo.example"

# key: (email, name, earlier emails)
ACCOUNTS = {
    "ali": (f"seller@{DOMAIN}", "Ali", ("demo@due.localhost",)),
    "james": (f"seller.partner@{DOMAIN}", "James", ("james.whitfield@metislegal.example",)),
    "priya": (f"seller.team@{DOMAIN}", "Priya", ("priya.nair@metislegal.example",)),
    "sara": (f"seller.associate@{DOMAIN}", "Sara", ("sara@due.localhost",)),
    "michael": (f"seller.cfo@{DOMAIN}", "Michael", ("michael.torres@coastalfreight.example",)),
    "emma": (f"buyer1@{DOMAIN}", "Emma", ("emma.clarke@northbridgecapital.example",)),
    "daniel": (f"buyer1.team@{DOMAIN}", "Daniel", ("daniel@buyer.localhost",)),
    "liam": (f"buyer2@{DOMAIN}", "Liam", ("liam.chen@harbourpoint.example",)),
    "grace": (f"vendor@{DOMAIN}", "Grace", ("admin@pacificpallets.example",)),
}


def email(key: str) -> str:
    return ACCOUNTS[key][0]


def name(key: str) -> str:
    return ACCOUNTS[key][1]
