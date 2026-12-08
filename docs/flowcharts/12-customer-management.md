# Customer Management Workflow

```mermaid
flowchart TD
    Cust(["Customers Page (/customers) or QuickCustomerModal"]) --> Form["Enter Name, Business, Type (doctor/farmer/pharmacy/hospital/other), Phone, GSTIN, Credit Limit"]
    Form --> Val["validateCustomerForm()"]
    Val -->|"Invalid"| Err["Show Validation Error"]
    Val -->|"Valid"| Save[("Save to db.customers")]
    Cust --> Hide["Toggle hidden Flag (Excludes from GST Registers)"]
    Cust --> Credit["View Balance & Credit Ledger (/credit)"]
    Cust --> DelCheck{"Has Sales?"}
    DelCheck -->|"Yes"| Block["Block Delete (Use Inactive / Hidden)"]
    DelCheck -->|"No"| Del["Delete Customer"]
```
