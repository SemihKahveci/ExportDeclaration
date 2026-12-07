import { Router } from "express";
import { requireAnyCapability, requireReadWriteCapabilities } from "../../common/middlewares/authorization.js";
import { asyncHandler } from "../../common/utils/asyncHandler.js";
import * as ctrl from "./customer.controller.js";

export const customerRouter = Router();

const CUSTOMER_READ = [
  "musteriler.view",
  "musteriler.edit",
  "dosya_takip.view",
  "dosya_takip.edit",
  "beyanname.view",
  "beyanname.write",
  "beyanname.approve",
  "gtip_malzeme.view",
  "gtip_malzeme.edit",
  "gtip_onay.view",
  "gtip_onay.approve",
  "gtip_hazirlik.view",
  "gtip_hazirlik.edit",
  "musteri_gtip.view",
  "musteri_gtip.edit"
];

customerRouter.get(
  "/:customerId/summary-plan",
  requireAnyCapability("musteriler.view", "musteriler.edit", "mailler.manage"),
  asyncHandler(ctrl.getSummaryPlan)
);
customerRouter.put(
  "/:customerId/summary-plan",
  requireAnyCapability("musteriler.edit", "mailler.manage"),
  asyncHandler(ctrl.putSummaryPlan)
);

customerRouter.use(requireReadWriteCapabilities(CUSTOMER_READ, ["musteriler.edit"]));

customerRouter.get("/", asyncHandler(ctrl.getCustomers));
customerRouter.post("/", asyncHandler(ctrl.postCustomer));
customerRouter.patch("/:id", asyncHandler(ctrl.patchCustomer));
customerRouter.delete("/:id", asyncHandler(ctrl.deleteCustomer));

customerRouter.get("/:customerId/addresses", asyncHandler(ctrl.getAddresses));
customerRouter.post("/:customerId/addresses", asyncHandler(ctrl.postAddress));
customerRouter.patch("/addresses/:id", asyncHandler(ctrl.patchAddress));
customerRouter.delete("/addresses/:id", asyncHandler(ctrl.deleteAddress));

customerRouter.get("/:customerId/domains", asyncHandler(ctrl.getDomains));
customerRouter.post("/:customerId/domains", asyncHandler(ctrl.postDomain));
customerRouter.patch("/domains/:id", asyncHandler(ctrl.patchDomain));
customerRouter.delete("/domains/:id", asyncHandler(ctrl.deleteDomain));

customerRouter.get("/:customerId/mails", asyncHandler(ctrl.getMails));
customerRouter.post("/:customerId/mails", asyncHandler(ctrl.postMail));
customerRouter.patch("/mails/:id", asyncHandler(ctrl.patchMail));
customerRouter.delete("/mails/:id", asyncHandler(ctrl.deleteMail));

customerRouter.get("/:customerId/document-rules", asyncHandler(ctrl.getDocRules));
customerRouter.post("/:customerId/document-rules", asyncHandler(ctrl.postDocRule));
customerRouter.patch("/document-rules/:id", asyncHandler(ctrl.patchDocRule));
customerRouter.delete("/document-rules/:id", asyncHandler(ctrl.deleteDocRule));

customerRouter.get("/:customerId/notification-rules", asyncHandler(ctrl.getNotifyRules));
customerRouter.post("/:customerId/notification-rules", asyncHandler(ctrl.postNotifyRule));
customerRouter.patch("/notification-rules/:id", asyncHandler(ctrl.patchNotifyRule));
customerRouter.delete("/notification-rules/:id", asyncHandler(ctrl.deleteNotifyRule));

customerRouter.get("/:customerId/ithalat-gondericiler", asyncHandler(ctrl.getIthalatGondericiler));
customerRouter.get("/:customerId/ithalat-declaration-field-rules", asyncHandler(ctrl.getIthalatDeclFieldRules));
customerRouter.put(
  "/:customerId/ithalat-declaration-field-rules/:gondericiNo",
  asyncHandler(ctrl.putIthalatDeclFieldRules)
);

customerRouter.get("/:customerId/declaration-field-rules", asyncHandler(ctrl.getDeclFieldRules));
customerRouter.post("/:customerId/declaration-field-rules", asyncHandler(ctrl.postDeclFieldRule));
customerRouter.patch("/declaration-field-rules/:id", asyncHandler(ctrl.patchDeclFieldRule));
customerRouter.delete("/declaration-field-rules/:id", asyncHandler(ctrl.deleteDeclFieldRule));
