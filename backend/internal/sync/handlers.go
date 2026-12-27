package sync

import (
	"errors"
	"fmt"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

const maxSyncBodyBytes = 10 << 20 // 10 MiB

type Handlers struct {
	store *Store
}

func NewHandlers(store *Store) *Handlers {
	return &Handlers{store: store}
}

type putRequest struct {
	UpdatedAt int64        `json:"updatedAt"`
	Data      TrainingData `json:"data"`
	Force     bool         `json:"force"`
}

func (h *Handlers) Get(c *gin.Context) {
	userID := c.GetInt64("userID")
	if known := c.GetHeader("If-None-Match"); known != "" {
		updatedAt, err := h.store.UpdatedAt(userID)
		if err != nil {
			loadFailed(c, err)
			return
		}
		if etag := etagFor(updatedAt); known == etag {
			c.Header("ETag", etag)
			c.Status(http.StatusNotModified)
			return
		}
	}
	snap, err := h.store.GetRaw(userID)
	if err != nil {
		loadFailed(c, err)
		return
	}
	c.Header("ETag", etagFor(snap.UpdatedAt))
	c.JSON(http.StatusOK, snap)
}

func etagFor(updatedAt int64) string { return fmt.Sprintf(`"%d"`, updatedAt) }

func loadFailed(c *gin.Context, err error) {
	log.Printf("[sync] load: %v", err)
	c.JSON(http.StatusInternalServerError, gin.H{"error": "读取云端数据失败，请稍后重试"})
}

func (h *Handlers) Put(c *gin.Context) {
	userID := c.GetInt64("userID")
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxSyncBodyBytes)
	var req putRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "训练数据过大，无法同步"})
			return
		}
		c.JSON(http.StatusBadRequest, gin.H{"error": "请求格式不正确"})
		return
	}
	if req.UpdatedAt < 1 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请求格式不正确"})
		return
	}
	snap, err := h.store.Put(userID, req.UpdatedAt, req.Data, req.Force)
	if errors.Is(err, ErrConflict) {
		c.JSON(http.StatusConflict, gin.H{
			"error":    "云端数据较新",
			"snapshot": snap,
		})
		return
	}
	if errors.Is(err, ErrValidation) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "训练数据格式不正确"})
		return
	}
	if err != nil {
		log.Printf("[sync] save: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "保存到云端失败，请稍后重试"})
		return
	}
	c.Header("ETag", etagFor(snap.UpdatedAt))
	// The client just sent this data; echoing it would double the traffic.
	c.JSON(http.StatusOK, Snapshot{UpdatedAt: snap.UpdatedAt})
}
