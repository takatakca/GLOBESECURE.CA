import test from "node:test";
import assert from "node:assert/strict";
import { officeSchema } from "../lib/office.mjs";
import { catalog, servicePath, serviceSchema } from "../lib/service-catalog.mjs";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const origins = ["https://office.example.invalid", "http://preview.example.invalid:8080"];

test("the Montréal office publishes only its address and weekday opening hours", () => {
  for (const origin of origins) {
    const office = officeSchema(origin);
    assert.deepEqual(officeSchema(origin + "/"), office);
    assert.deepEqual(office, {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      "@id": origin + "/#bureau",
      name: "GlobeSecure",
      url: origin + "/",
      address: {
        "@type": "PostalAddress",
        streetAddress: "7405B Rue Vérité",
        addressLocality: "Montréal",
        addressRegion: "QC",
        addressCountry: "CA"
      },
      openingHoursSpecification: [{
        "@type": "OpeningHoursSpecification",
        dayOfWeek: weekdays.map(day => "https://schema.org/" + day),
        opens: "08:00",
        closes: "18:00"
      }]
    });
  }
});

test("all 18 localized services point to the same office on their own origin", () => {
  for (const origin of origins) {
    const office = officeSchema(origin);
    const urls = new Set();
    for (const lang of ["fr", "en", "es"]) {
      const services = catalog(lang);
      assert.equal(services.length, 6);
      for (const service of services) {
        const schema = serviceSchema(lang, service, origin + "/");
        assert.equal(schema.url, origin + servicePath(lang, service.key));
        urls.add(schema.url);
        assert.deepEqual(schema.provider, {
          "@type": "Organization", "@id": office["@id"], name: office.name, url: office.url
        }, schema.url);
      }
    }
    assert.equal(urls.size, 18);
  }
});
