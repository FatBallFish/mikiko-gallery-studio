package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHandlePublicCatalogMethodAndEmptyFallback(t *testing.T) {
	api := &API{}

	postRec := httptest.NewRecorder()
	api.HandlePublicCatalog(postRec, httptest.NewRequest(http.MethodPost, "/api/public/v1/catalog", nil))
	if postRec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("POST status = %d, want %d", postRec.Code, http.StatusMethodNotAllowed)
	}

	getRec := httptest.NewRecorder()
	api.HandlePublicCatalog(getRec, httptest.NewRequest(http.MethodGet, "/api/public/v1/catalog", nil))
	if getRec.Code != http.StatusOK {
		t.Fatalf("GET status = %d, want %d", getRec.Code, http.StatusOK)
	}
	var payload struct {
		Data struct {
			Plans  []any `json:"plans"`
			Models []any `json:"models"`
		} `json:"data"`
	}
	if err := json.Unmarshal(getRec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("unmarshal response: %v", err)
	}
	if payload.Data.Plans == nil || payload.Data.Models == nil {
		t.Fatalf("expected non-nil plans and models slices, got %+v", payload.Data)
	}
}
